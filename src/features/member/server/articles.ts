import 'server-only';

import { revalidatePath } from 'next/cache';
import { NotificationType, type ArticleAudience } from '@prisma/client';
import { eventBus, EVENTS } from '@/lib/events/bus';
import { db } from '@/lib/db';
import { createNotificationAction } from '@/lib/notifications';

/* Article drafting shared by the write page's server actions and the MCP tools. Callers check who may write. */

export type Writer = { id: string; name: string | null; username: string | null };
export type DraftInput = {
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
  /** SEO overrides; null clears one. */
  seoTitle?: string | null;
  seoDescription?: string | null;
  canonicalUrl?: string | null;
  ogImage?: string | null;
  /** The search phrase the article targets (SEO tab checks only); null clears it. */
  focusKeyword?: string | null;
  /** One of the writer's own series, or null to take the article out of its series. */
  seriesId?: string | null;
};
export type DraftResult = { success: true; id: string } | { success: false; error: string };

export async function upsertTags(tagNames: string[]): Promise<string[]> {
  const ids: string[] = [];
  for (const name of tagNames) {
    const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const tag = await db.tag.upsert({
      where: { slug },
      update: {},
      create: { name: name.trim(), slug },
    });
    ids.push(tag.id);
  }
  return ids;
}

const profilePath = (u: Writer) => `/@${u.username || u.id}`;

/**
 * Where the article goes in a series: checks the writer owns it and puts a newly added article last.
 * Returns null when nothing changes, or an error message.
 */
async function seriesPlacement(user: Writer, seriesId: string | null | undefined, current?: { id: string; seriesId: string | null }) {
  if (seriesId === undefined || seriesId === (current?.seriesId ?? null)) return null;
  if (seriesId === null) return { data: { seriesId: null, seriesOrder: null } };
  const series = await db.series.findUnique({ where: { id: seriesId }, select: { authorId: true } });
  if (!series || series.authorId !== user.id) return { error: 'Bạn chỉ có thể thêm bài vào series của mình.' };
  const last = await db.article.aggregate({ where: { seriesId, ...(current && { id: { not: current.id } }) }, _max: { seriesOrder: true } });
  return { data: { seriesId, seriesOrder: (last._max.seriesOrder ?? 0) + 1 } };
}

export async function createDraft(user: Writer, data: DraftInput): Promise<DraftResult> {
  const existing = await db.article.findUnique({ where: { slug: data.slug } });
  if (existing) return { success: false, error: 'Slug đã tồn tại.' };

  const topic = await db.topic.findUnique({ where: { id: data.topicId } });
  if (!topic) return { success: false, error: 'Chủ đề không hợp lệ hoặc không tồn tại.' };

  const placement = await seriesPlacement(user, data.seriesId);
  if (placement && 'error' in placement) return { success: false, error: placement.error! };

  const tagIds = await upsertTags(data.tags ?? []);

  const article = await db.article.create({
    data: {
      title: data.title,
      slug: data.slug,
      summary: data.summary,
      overview: data.overview,
      objectives: data.objectives,
      content: data.content,
      cover: data.cover,
      coverPosition: data.coverPosition,
      thumbnail: data.thumbnail,
      thumbnailPosition: data.thumbnailPosition,
      topicId: data.topicId,
      audience: 'MEMBERS',
      status: 'DRAFT',
      readTime: data.readTime ?? 5,
      seoTitle: data.seoTitle ?? null,
      seoDescription: data.seoDescription ?? null,
      canonicalUrl: data.canonicalUrl ?? null,
      ogImage: data.ogImage ?? null,
      authorId: user.id,
      ...placement?.data,
      tags: { create: tagIds.map(tagId => ({ tagId })) },
    },
  });

  revalidatePath(profilePath(user));
  return { success: true, id: article.id };
}

export async function updateDraft(user: Writer, id: string, data: Partial<DraftInput>): Promise<DraftResult> {
  const article = await db.article.findUnique({ where: { id } });
  if (!article) return { success: false, error: 'Bài viết không tồn tại.' };
  if (article.authorId !== user.id) return { success: false, error: 'Bạn chỉ có thể sửa bài viết của mình.' };
  if (article.status === 'PUBLISHED') return { success: false, error: 'Không thể sửa bài đã được duyệt. Liên hệ admin.' };

  const placement = await seriesPlacement(user, data.seriesId, article);
  if (placement && 'error' in placement) return { success: false, error: placement.error! };

  if (data.tags !== undefined) {
    const tagIds = await upsertTags(data.tags);
    await db.articleTag.deleteMany({ where: { articleId: id } });
    await db.articleTag.createMany({ data: tagIds.map(tagId => ({ articleId: id, tagId })) });
  }

  await db.article.update({
    where: { id },
    data: {
      ...(data.title && { title: data.title }),
      ...(data.slug && { slug: data.slug }),
      ...(data.summary !== undefined && { summary: data.summary }),
      ...(data.overview !== undefined && { overview: data.overview }),
      ...(data.objectives !== undefined && { objectives: data.objectives }),
      ...(data.content !== undefined && { content: data.content }),
      ...(data.cover !== undefined && { cover: data.cover }),
      ...(data.coverPosition !== undefined && { coverPosition: data.coverPosition }),
      ...(data.thumbnail !== undefined && { thumbnail: data.thumbnail }),
      ...(data.thumbnailPosition !== undefined && { thumbnailPosition: data.thumbnailPosition }),
      ...(data.topicId && { topicId: data.topicId }),
      ...(data.readTime && { readTime: data.readTime }),
      ...(data.seoTitle !== undefined && { seoTitle: data.seoTitle }),
      ...(data.seoDescription !== undefined && { seoDescription: data.seoDescription }),
      ...(data.canonicalUrl !== undefined && { canonicalUrl: data.canonicalUrl }),
      ...(data.ogImage !== undefined && { ogImage: data.ogImage }),
      ...(data.focusKeyword !== undefined && { focusKeyword: data.focusKeyword }),
      ...placement?.data,
    },
  });

  revalidatePath(profilePath(user));
  return { success: true, id };
}

export async function submitForReview(user: Writer, id: string): Promise<DraftResult> {
  const article = await db.article.findUnique({ where: { id } });
  if (!article) return { success: false, error: 'Bài viết không tồn tại.' };
  if (article.authorId !== user.id) return { success: false, error: 'Bạn chỉ có thể gửi bài viết của mình.' };

  if (article.status !== 'DRAFT' && article.status !== 'REJECTED') {
    return { success: false, error: 'Bài viết đang được xử lý, không thể gửi lại.' };
  }

  const isResubmit = article.status === 'REJECTED';

  await db.article.update({
    where: { id },
    data: {
      status: 'PENDING',
      // Xoá lý do từ chối cũ khi resubmit để UI admin/member không hiển thị stale
      ...(isResubmit && { rejectionReason: null }),
    },
  });

  // Notify Admins — song song và không chặn response nếu 1 admin lỗi
  const admins = await db.user.findMany({
    where: { role: 'ADMIN' },
    select: { id: true }
  });

  const title = isResubmit
    ? `Yêu cầu phê duyệt lại`
    : `Yêu cầu phê duyệt mới`;
  const message = isResubmit
    ? `${user.name || 'Thành viên'} vừa gửi lại bài viết "${article.title}" sau chỉnh sửa.`
    : `Bài viết "${article.title}" vừa được gửi bởi ${user.name || 'Thành viên'}.`;

  await Promise.allSettled(
    admins.map(admin =>
      createNotificationAction(
        admin.id,
        NotificationType.ARTICLE_SUBMITTED,
        title,
        { message, link: `/admin/documents?tab=pending` },
      ),
    ),
  );

  revalidatePath(profilePath(user));
  revalidatePath('/admin/documents');
  return { success: true, id };
}

/**
 * Publish one of the user's own articles straight away, skipping review. Only for admins: the caller checks the role.
 * Same side effects as approving it in the admin: activity, follower notifications, fresh pages.
 */
export async function publishOwnArticle(user: Writer, id: string, audience?: ArticleAudience): Promise<DraftResult & { slug?: string }> {
  const article = await db.article.findUnique({ where: { id } });
  if (!article) return { success: false, error: 'Bài viết không tồn tại.' };
  if (article.authorId !== user.id) return { success: false, error: 'Chỉ đăng được bài của chính bạn.' };
  if (article.status === 'PUBLISHED') return { success: false, error: 'Bài đã được đăng.' };

  const updated = await db.article.update({
    where: { id },
    data: {
      status: 'PUBLISHED',
      publishedAt: article.publishedAt ?? new Date(),
      rejectionReason: null,
      ...(audience && { audience }),
    },
  });

  eventBus.emit(EVENTS.ARTICLE_PUBLISHED, {
    articleId: updated.id,
    slug: updated.slug,
    title: updated.title,
    actorId: user.id,
    authorName: user.name || 'Thành viên',
  });

  revalidatePath('/');
  revalidatePath(`/article/${updated.slug}`);
  revalidatePath(profilePath(user));
  revalidatePath('/admin/documents');
  return { success: true, id: updated.id, slug: updated.slug };
}

/**
 * Change only the SEO fields of one of the user's articles, published ones included.
 * Admins only: SEO is set by admins, never by authors. The caller passes whether the user is one.
 */
export async function updateArticleSeo(
  user: Writer & { isAdmin: boolean }, id: string,
  data: Pick<DraftInput, 'seoTitle' | 'seoDescription' | 'canonicalUrl' | 'ogImage'> & { summary?: string },
): Promise<DraftResult> {
  if (!user.isAdmin) return { success: false, error: 'Chỉ quản trị viên mới đặt được SEO.' };
  const article = await db.article.findUnique({ where: { id }, select: { authorId: true, status: true, slug: true } });
  if (!article || article.authorId !== user.id) return { success: false, error: 'Bài viết không tồn tại.' };
  await db.article.update({ where: { id }, data });
  revalidatePath(`/article/${article.slug}`);
  revalidatePath(profilePath(user));
  return { success: true, id };
}
