import 'server-only';

import { CommentStatus } from '@prisma/client';
import { db } from '@/lib/db';
import { eventBus, EVENTS } from '@/lib/events/bus';
import { createNotificationAction } from '@/lib/notifications';

/*
 * Posting and reading an article's comments, shared by the site (actions/comment.ts, signed in by
 * session) and the MCP connector (signed in by key or OAuth), so both notify the same people.
 */

export const MAX_COMMENT_IMAGES = 4;
export const MAX_COMMENT_LENGTH = 1000;

const AUTHOR = { select: { id: true, name: true, image: true, username: true } } as const;

/** Only images uploaded through the comment-image endpoint (local or Azure), never outside URLs. */
export function cleanCommentImages(images: unknown): string[] {
  return (Array.isArray(images) ? images : [])
    .filter((u): u is string => typeof u === 'string' && (u.startsWith('/uploads/comments/') || (u.includes('.blob.core.windows.net/') && u.includes('/comments/'))))
    .slice(0, MAX_COMMENT_IMAGES);
}

/**
 * Create a comment (or a reply, with `parentId`) as `user`, then log it and notify the article's author
 * and, for a reply, the parent comment's author. The caller checks the user may read the article.
 */
export async function postComment(user: { id: string; name: string | null }, articleId: string, content: string, parentId?: string, images: string[] = []) {
  const trimmed = content.trim();
  if (trimmed.length > MAX_COMMENT_LENGTH) return { ok: false as const, error: `Bình luận tối đa ${MAX_COMMENT_LENGTH} ký tự.` };
  const cleanImages = cleanCommentImages(images);
  if (!trimmed && cleanImages.length === 0) return { ok: false as const, error: 'Bình luận phải có nội dung hoặc ít nhất 1 ảnh.' };

  if (parentId) {
    const parent = await db.comment.findUnique({ where: { id: parentId }, select: { articleId: true, status: true } });
    if (!parent || parent.articleId !== articleId || parent.status !== CommentStatus.VISIBLE) return { ok: false as const, error: 'Bình luận gốc không còn.' };
  }

  const comment = await db.comment.create({
    data: { content: trimmed, images: cleanImages, articleId, authorId: user.id, parentId: parentId ?? null },
    include: { author: AUTHOR },
  });

  const article = await db.article.findUnique({ where: { id: articleId }, select: { title: true, slug: true, authorId: true } });
  if (article) {
    const commenterName = user.name ?? 'Ai đó';
    const message = trimmed ? `"${trimmed.slice(0, 80)}${trimmed.length > 80 ? '...' : ''}"` : `[đã gửi ${cleanImages.length} ảnh]`;

    eventBus.emit(EVENTS.COMMENT_POSTED, { commentId: comment.id, articleTitle: article.title, articleSlug: article.slug, authorName: commenterName, actorId: user.id });

    // The article's author, unless they wrote it themselves (fire-and-forget).
    if (article.authorId !== user.id) {
      void createNotificationAction(article.authorId, 'COMMENT_REPLY', `${commenterName} đã bình luận bài viết của bạn`, { message, link: `/article/${article.slug}`, email: 'replies' });
    }
    // Whoever wrote the comment being answered, unless that's the commenter or the article's author (already told).
    if (parentId) {
      const parent = await db.comment.findUnique({ where: { id: parentId }, select: { authorId: true } });
      if (parent && parent.authorId !== user.id && parent.authorId !== article.authorId) {
        void createNotificationAction(parent.authorId, 'COMMENT_REPLY', `${commenterName} đã trả lời bình luận của bạn`, { message, link: `/article/${article.slug}`, email: 'replies' });
      }
    }
  }

  return { ok: true as const, comment: { ...comment, images: cleanImages } };
}

export type ThreadComment = {
  id: string;
  content: string;
  images: string[];
  createdAt: Date;
  parentId: string | null;
  author: { id: string; name: string | null; image: string | null; username: string | null };
  likeCount: number;
  dislikeCount: number;
  replies: ThreadComment[];
};

/** An article's visible comments, newest first, each with its visible replies (oldest first). */
export async function listArticleComments(articleId: string): Promise<ThreadComment[]> {
  const rows = await db.comment.findMany({
    where: { articleId, status: CommentStatus.VISIBLE },
    orderBy: { createdAt: 'asc' },
    include: { author: AUTHOR, likes: { select: { type: true } } },
  });
  const shape = (c: (typeof rows)[number]): ThreadComment => ({
    id: c.id, content: c.content, images: c.images, createdAt: c.createdAt, parentId: c.parentId, author: c.author,
    likeCount: c.likes.filter(l => l.type === 'LIKE').length,
    dislikeCount: c.likes.filter(l => l.type === 'DISLIKE').length,
    replies: [],
  });
  const top = rows.filter(c => !c.parentId).map(shape);
  const byId = new Map(top.map(c => [c.id, c]));
  for (const r of rows) if (r.parentId) byId.get(r.parentId)?.replies.push(shape(r));
  return top.reverse();
}

/* ── Moderation: admins manage every comment, writers the comments on their own articles ── */

export type ModerationScope = { userId: string; admin: boolean };
export type ManagedComment = {
  id: string; content: string; images: string[]; status: CommentStatus; createdAt: Date; parentId: string | null;
  author: { id: string; name: string | null; username: string | null };
  article: { id: string; title: string; slug: string; thumbnail: string | null; cover: string | null };
  replies: number; likes: number;
};

const scopeWhere = (s: ModerationScope) => (s.admin ? {} : { article: { authorId: s.userId } });

/** Top-level comments in the caller's scope, filtered like /admin/comments, with a count per status. */
export async function listManagedComments(scope: ModerationScope, o: { status?: CommentStatus; search?: string; sort?: 'newest' | 'oldest'; page?: number; limit?: number; articleId?: string; groupByArticle?: boolean } = {}) {
  const { status, search, sort = 'newest', page = 1, limit = 10, articleId, groupByArticle } = o;
  const base = {
    ...scopeWhere(scope),
    parentId: null,
    ...(articleId && { articleId }),
    ...(search && { OR: [{ content: { contains: search, mode: 'insensitive' as const } }, { author: { name: { contains: search, mode: 'insensitive' as const } } }] }),
  };
  const where = { ...base, ...(status && { status }) };
  const [rows, total, visible, hidden, spam] = await Promise.all([
    db.comment.findMany({
      where,
      // Grouped: one article's comments stay together across pages, newest articles first.
      orderBy: groupByArticle
        ? [{ article: { publishedAt: 'desc' as const } }, { articleId: 'asc' as const }, { createdAt: sort === 'oldest' ? 'asc' as const : 'desc' as const }]
        : { createdAt: sort === 'oldest' ? 'asc' : 'desc' },
      skip: (page - 1) * limit, take: limit,
      select: {
        id: true, content: true, images: true, status: true, createdAt: true, parentId: true,
        author: { select: { id: true, name: true, username: true } },
        article: { select: { id: true, title: true, slug: true, thumbnail: true, cover: true } },
        _count: { select: { replies: true, likes: { where: { type: 'LIKE' } } } },
      },
    }),
    db.comment.count({ where }),
    db.comment.count({ where: { ...base, status: CommentStatus.VISIBLE } }),
    db.comment.count({ where: { ...base, status: CommentStatus.HIDDEN } }),
    db.comment.count({ where: { ...base, status: CommentStatus.SPAM } }),
  ]);
  const comments: ManagedComment[] = rows.map(({ _count, ...c }) => ({ ...c, replies: _count.replies, likes: _count.likes }));
  // How many comments (in this filter) each article on the page has, for the group headers.
  const perArticle = groupByArticle && comments.length
    ? Object.fromEntries((await db.comment.groupBy({ by: ['articleId'], where: { ...where, articleId: { in: [...new Set(comments.map(c => c.article.id))] } }, _count: { _all: true } })).map(g => [g.articleId, g._count._all]))
    : {};
  return { comments, perArticle, total, pages: Math.max(1, Math.ceil(total / limit)), page, counts: { all: visible + hidden + spam, visible, hidden, spam } };
}

/** A comment the caller may moderate, or null. */
async function moderatable(scope: ModerationScope, id: string) {
  const c = await db.comment.findUnique({ where: { id }, select: { id: true, article: { select: { authorId: true, slug: true } } } });
  return c && (scope.admin || c.article.authorId === scope.userId) ? c : null;
}

export async function setCommentStatus(scope: ModerationScope, id: string, status: CommentStatus) {
  const c = await moderatable(scope, id);
  if (!c) return { ok: false as const, error: 'Không tìm thấy bình luận bạn quản lý được.' };
  await db.comment.update({ where: { id }, data: { status } });
  return { ok: true as const };
}

/** Deletes the comment with its replies (replies sit one level deep, and the relation doesn't cascade). */
export async function deleteManagedComment(scope: ModerationScope, id: string) {
  const c = await moderatable(scope, id);
  if (!c) return { ok: false as const, error: 'Không tìm thấy bình luận bạn quản lý được.' };
  await db.$transaction([db.comment.deleteMany({ where: { parentId: id } }), db.comment.delete({ where: { id } })]);
  return { ok: true as const };
}
