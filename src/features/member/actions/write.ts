'use server';

import { auth } from '@/auth';
import { db } from '@/lib/db';
import { revalidatePath } from 'next/cache';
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

export async function createMemberArticleAction(data: MemberArticleFormData): Promise<ActionResult> {
  return createDraft(await requireWriter(), data);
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
  return updateDraft(await requireWriter(), id, data);
}

export async function deleteMemberArticleAction(id: string): Promise<ActionResult> {
  const user = await requireWriter();

  const article = await db.article.findUnique({ where: { id } });
  if (!article) return { success: false, error: 'Bài viết không tồn tại.' };
  if (article.authorId !== user.id) return { success: false, error: 'Bạn chỉ có thể xoá bài viết của mình.' };
  if (article.status === 'PUBLISHED') return { success: false, error: 'Không thể xoá bài đã được duyệt. Liên hệ admin.' };

  await db.article.delete({ where: { id } });

  revalidatePath(`/@${user.username || user.id}`);
  return { success: true, id };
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
