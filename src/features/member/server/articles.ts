import 'server-only';

import { revalidatePath } from 'next/cache';
import { NotificationType } from '@prisma/client';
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

export async function createDraft(user: Writer, data: DraftInput): Promise<DraftResult> {
  const existing = await db.article.findUnique({ where: { slug: data.slug } });
  if (existing) return { success: false, error: 'Slug đã tồn tại.' };

  const topic = await db.topic.findUnique({ where: { id: data.topicId } });
  if (!topic) return { success: false, error: 'Chủ đề không hợp lệ hoặc không tồn tại.' };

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
      authorId: user.id,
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
