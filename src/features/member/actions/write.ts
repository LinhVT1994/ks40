'use server';

import { auth } from '@/auth';
import { db } from '@/lib/db';
import { revalidatePath, updateTag } from 'next/cache';
import { ArticleStatus, ArticleAudience, ArticleBadge, NotificationType } from '@prisma/client';
import { createNotificationAction } from '@/lib/notifications';
import { eventBus, EVENTS } from '@/lib/events/bus';
import { createDraft, updateDraft, submitForReview } from '../server/articles';

type ActionResult = { success: true; id: string } | { success: false; error: string };

export type MemberArticleFormData = {
  title: string;
  slug: string;
  summary?: string;
  overview?: string;
  objectives?: string;
  content: string;
  cover?: string;
  coverPosition?: string;
  thumbnail?: string;
  thumbnailPosition?: string;
  topicId: string;
  tags?: string[];
  readTime?: number;
  seriesId?: string | null;
};

async function requireWriter() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) throw new Error('Unauthorized');
  const user = await db.user.findUnique({ 
    where: { id: userId }, 
    select: { id: true, name: true, role: true, canWrite: true, username: true } 
  });
  
  if (!user) throw new Error('Unauthorized');
  
  // Use a type-safe check for canWrite - cast to any since we know the schema but TS might be stale
  const castUser = user as any;
  const isAuthorized = user.role === 'ADMIN' || castUser.canWrite;
  if (!isAuthorized) throw new Error('Bạn chưa được cấp quyền viết bài.');
  
  return user;
}

/** SEO overrides are set by admins only (ArticleSeoSheet, MCP); strip them from anyone else's payload. */
const SEO_KEYS = ['seoTitle', 'seoDescription', 'canonicalUrl', 'ogImage'] as const;
function withoutSeoUnlessAdmin<T extends object>(user: { role: string }, data: T): T {
  if (user.role === 'ADMIN') return data;
  const copy = { ...data } as Record<string, unknown>;
  for (const k of SEO_KEYS) delete copy[k];
  return copy as T;
}

export async function createMemberArticleAction(data: MemberArticleFormData): Promise<ActionResult> {
  const user = await requireWriter();
  return createDraft(user, withoutSeoUnlessAdmin(user, data));
}

export async function updateArticleQuickAction(
  id: string,
  patch: { status?: ArticleStatus; audience?: ArticleAudience; rejectionReason?: string; badges?: ArticleBadge[] }
) {
  try {
    const session = await auth();
    const role = (session?.user as { role?: string } | undefined)?.role;
    if (role !== 'ADMIN') {
      return { success: false, error: 'Chỉ quản trị viên mới có quyền thực hiện thao tác này.' };
    }

    const updateData: any = { ...patch };

    // If status is PUBLISHED, ensure publishedAt is set
    if (patch.status === 'PUBLISHED') {
      const current = await db.article.findUnique({ where: { id }, select: { publishedAt: true } });
      if (!current?.publishedAt) {
        updateData.publishedAt = new Date();
      }
    }

    const updated = await db.article.update({
      where: { id },
      data: updateData,
      include: { author: { select: { id: true, name: true } } }
    });
    
    // Send Notifications
    if (patch.status === 'PUBLISHED') {
      // 1. Notify the author
      await createNotificationAction(
        updated.authorId,
        NotificationType.ARTICLE_APPROVED,
        `Bài viết "${updated.title}" được phê duyệt!`,
        { 
          message: 'Chúc mừng! Bài viết của bạn đã được xuất bản chính thức.',
          link: `/me?tab=published` 
        }
      );

      // 2. Trigger global event (logs activity, notifies other users)
      const author = await db.user.findUnique({
        where: { id: updated.authorId },
        select: { name: true }
      });

      eventBus.emit(EVENTS.ARTICLE_PUBLISHED, {
        articleId: updated.id,
        slug: updated.slug,
        title: updated.title,
        actorId: updated.authorId,
        authorName: author?.name || 'Thành viên',
      });

      // 3. Revalidate related paths
      revalidatePath('/');
      revalidatePath(`/article/${updated.slug}`);
    } else if (patch.status === 'REJECTED') {
      await createNotificationAction(
        updated.authorId,
        NotificationType.ARTICLE_REJECTED,
        `Bài phản hồi về nội dung: ${updated.title}`,
        { 
          message: patch.rejectionReason || 'Vui lòng kiểm tra lại nội dung và chỉnh sửa theo yêu cầu của Admin.',
          link: `/write/${updated.id}` 
        }
      );
    }
    
    revalidatePath('/admin/documents');
    return { success: true, data: updated };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function updateMemberArticleAction(id: string, data: Partial<MemberArticleFormData>): Promise<ActionResult> {
  const user = await requireWriter();
  return updateDraft(user, id, withoutSeoUnlessAdmin(user, data));
}

/** The signed-in user, for actions on articles they already own (writing rights are not needed to remove or pin their own). */
async function requireUser() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) throw new Error('Unauthorized');
  const user = await db.user.findUnique({ where: { id: userId }, select: { id: true, username: true } });
  if (!user) throw new Error('Unauthorized');
  return user;
}

/** Deletes one of the author's own articles, published ones included; its comments, likes, ratings and bookmarks go with it. */
export async function deleteMemberArticleAction(id: string): Promise<ActionResult> {
  const user = await requireUser();

  const article = await db.article.findUnique({ where: { id }, select: { authorId: true, status: true, slug: true } });
  if (!article) return { success: false, error: 'Bài viết không tồn tại.' };
  if (article.authorId !== user.id) return { success: false, error: 'Bạn chỉ có thể xoá bài viết của mình.' };

  await db.article.delete({ where: { id } });

  revalidatePath(`/@${user.username || user.id}`);
  revalidatePath('/me');
  if (article.status === 'PUBLISHED') {
    updateTag('articles');
    revalidatePath('/');
    revalidatePath(`/article/${article.slug}`);
  }
  return { success: true, id };
}

const MAX_PINNED = 3;

/** Pins or unpins one of the author's published articles at the top of their profile (at most three pinned). */
export async function togglePinArticleAction(id: string): Promise<{ success: true; pinnedAt: Date | null } | { success: false; error: string }> {
  const user = await requireUser();

  const article = await db.article.findUnique({ where: { id }, select: { authorId: true, status: true, pinnedAt: true } });
  if (!article || article.authorId !== user.id) return { success: false, error: 'Bài viết không tồn tại.' };
  if (article.status !== 'PUBLISHED') return { success: false, error: 'Chỉ ghim được bài đã đăng.' };

  if (!article.pinnedAt) {
    const pinned = await db.article.count({ where: { authorId: user.id, status: 'PUBLISHED', pinnedAt: { not: null } } });
    if (pinned >= MAX_PINNED) return { success: false, error: `Chỉ ghim tối đa ${MAX_PINNED} bài. Bỏ ghim một bài trước.` };
  }

  const pinnedAt = article.pinnedAt ? null : new Date();
  await db.article.update({ where: { id }, data: { pinnedAt } });

  revalidatePath(`/@${user.username || user.id}`);
  revalidatePath('/me');
  return { success: true, pinnedAt };
}

export async function submitMemberArticleAction(id: string): Promise<ActionResult> {
  return submitForReview(await requireWriter(), id);
}

export async function getMemberDraftsAction(): Promise<{
  articles: Array<{
    id: string; title: string; slug: string; summary: string | null;
    status: 'DRAFT' | 'PENDING' | 'REJECTED';
    topicId: string; createdAt: Date; updatedAt: Date;
    content: string; thumbnail: string | null;
    topic: { label: string; slug: string; color: string | null };
  }>;
}> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { articles: [] };

  const articles = await db.article.findMany({
    where: {
      authorId: userId,
      status: { in: ['DRAFT', 'PENDING' as any, 'REJECTED' as any] }
    },
    orderBy: { updatedAt: 'desc' },
    select: {
      id: true,
      title: true,
      slug: true,
      summary: true,
      status: true,
      content: true,
      topicId: true,
      createdAt: true,
      updatedAt: true,
      thumbnail: true,
      topic: {
        select: {
          label: true,
          slug: true,
          color: true
        }
      }
    }
  });

  return { articles: articles as any };
}

export async function getMemberArticleByIdAction(id: string) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;

  const article = await db.article.findUnique({
    where: { id },
    include: {
      tags: { include: { tag: true } },
      topic: { select: { id: true, label: true, slug: true } },
    },
  });

  if (!article || article.authorId !== userId) return null;
  return article;
}

// ── Per-article SEO (ArticleSeoSheet) ────────────────────────────────

export type ArticleSeoFields = { seoTitle: string; seoDescription: string; canonicalUrl: string; ogImage: string; focusKeyword: string };

/** Current SEO overrides of any article. Admins only: SEO is set by admins, not by authors. */
export async function getArticleSeoAction(id: string): Promise<(ArticleSeoFields & { status: ArticleStatus; canEdit: boolean }) | null> {
  const user = await requireWriter();
  if (user.role !== 'ADMIN') return null;
  const a = await db.article.findUnique({
    where: { id },
    select: { status: true, seoTitle: true, seoDescription: true, canonicalUrl: true, ogImage: true, focusKeyword: true },
  });
  if (!a) return null;
  return {
    seoTitle: a.seoTitle ?? '', seoDescription: a.seoDescription ?? '', canonicalUrl: a.canonicalUrl ?? '', ogImage: a.ogImage ?? '',
    focusKeyword: a.focusKeyword ?? '',
    status: a.status, canEdit: true,
  };
}

/** Save the four SEO overrides; empty fields fall back to the title, summary, own URL and cover. */
export async function saveArticleSeoAction(id: string, input: ArticleSeoFields): Promise<ActionResult> {
  const user = await requireWriter();
  if (user.role !== 'ADMIN') return { success: false, error: 'Chỉ quản trị viên mới đặt được SEO.' };
  const clean = (s: string) => s.replace(/\s+/g, ' ').trim() || null;
  const data = {
    seoTitle: clean(input.seoTitle),
    seoDescription: clean(input.seoDescription),
    canonicalUrl: clean(input.canonicalUrl),
    ogImage: clean(input.ogImage),
    focusKeyword: clean(input.focusKeyword ?? ''),
  };
  // Same limits as the database CHECK constraints (migration 20261203000000_article_seo).
  if (data.seoTitle && data.seoTitle.length > 100) return { success: false, error: 'Tiêu đề SEO tối đa 100 ký tự.' };
  if (data.seoDescription && data.seoDescription.length > 300) return { success: false, error: 'Mô tả SEO tối đa 300 ký tự.' };
  if (data.focusKeyword && data.focusKeyword.length > 100) return { success: false, error: 'Từ khoá chính tối đa 100 ký tự.' };
  for (const [field, label] of [['canonicalUrl', 'Canonical URL'], ['ogImage', 'Ảnh chia sẻ']] as const) {
    const v = data[field];
    if (!v) continue;
    const isUpload = field === 'ogImage' && v.startsWith('/');
    try {
      if (!isUpload && new URL(v).protocol !== 'https:') throw new Error();
    } catch {
      return { success: false, error: `${label} phải là đường dẫn https:// đầy đủ.` };
    }
  }

  const a = await db.article.findUnique({ where: { id }, select: { slug: true } });
  if (!a) return { success: false, error: 'Bài viết không tồn tại.' };
  await db.article.update({ where: { id }, data });
  revalidatePath(`/article/${a.slug}`);
  return { success: true, id };
}
