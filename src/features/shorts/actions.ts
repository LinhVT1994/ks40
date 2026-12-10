'use server';

import { revalidatePath } from 'next/cache';
import { ArticleStatus, NotificationType } from '@prisma/client';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { createNotificationAction } from '@/lib/notifications';
import { isUploadedUrl } from './media';
import { parseYouTubeId } from './youtube';

/* ---------- reading ---------- */

const FEED_SELECT = {
  id: true,
  youtubeId: true,
  videoUrl: true,
  posterUrl: true,
  title: true,
  caption: true,
  viewCount: true,
  publishedAt: true,
  author: { select: { id: true, name: true, image: true, username: true } },
  topic: { select: { id: true, slug: true, label: true, color: true } },
  article: { select: { slug: true, title: true, readTime: true, status: true } },
} as const;

export type FeedShort = {
  id: string;
  youtubeId: string | null;
  videoUrl: string | null;
  posterUrl: string | null;
  title: string;
  caption: string | null;
  viewCount: number;
  publishedAt: Date | null;
  author: { id: string; name: string | null; image: string | null; username: string | null };
  topic: { id: string; slug: string; label: string; color: string | null } | null;
  /** Only a published article is linked. */
  article: { slug: string; title: string; readTime: number } | null;
};

function toFeed(s: {
  id: string; youtubeId: string | null; videoUrl: string | null; posterUrl: string | null; title: string; caption: string | null; viewCount: number;
  publishedAt: Date | null;
  author: FeedShort['author']; topic: FeedShort['topic'];
  article: { slug: string; title: string; readTime: number; status: ArticleStatus } | null;
}): FeedShort {
  const { article, ...rest } = s;
  return {
    ...rest,
    article: article && article.status === ArticleStatus.PUBLISHED
      ? { slug: article.slug, title: article.title, readTime: article.readTime }
      : null,
  };
}

/** Published shorts, newest first; `first` (a short's id) goes to the top, for /shorts/[id]. */
export async function getShortsFeedAction(opts: { first?: string; take?: number } = {}) {
  const take = Math.min(Math.max(opts.take ?? 30, 1), 60);
  const where = { status: ArticleStatus.PUBLISHED };
  const [first, rest] = await Promise.all([
    opts.first ? db.short.findFirst({ where: { id: opts.first, status: ArticleStatus.PUBLISHED }, select: FEED_SELECT }) : null,
    db.short.findMany({
      where: opts.first ? { ...where, id: { not: opts.first } } : where,
      orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
      take,
      select: FEED_SELECT,
    }),
  ]);
  return [...(first ? [first] : []), ...rest].map(toFeed);
}

/** One page of published shorts, newest first, for the /shorts grid; pages count from 1. `topic` is a topic's slug. */
export async function getShortsPageAction(page: number, opts: { topic?: string; perPage?: number } = {}) {
  const perPage = opts.perPage ?? 12;
  const where = { status: ArticleStatus.PUBLISHED, ...(opts.topic ? { topic: { slug: opts.topic } } : {}) };
  const total = await db.short.count({ where });
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const current = Math.min(Math.max(Math.floor(page) || 1, 1), totalPages);
  const rows = await db.short.findMany({
    where,
    orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
    skip: (current - 1) * perPage,
    take: perPage,
    select: FEED_SELECT,
  });
  return { shorts: rows.map(toFeed), total, page: current, totalPages };
}

/** The topics that have published shorts, the busiest first, for the chips above the grid. */
export async function getShortsTopicsAction() {
  const groups = await db.short.groupBy({
    by: ['topicId'],
    where: { status: ArticleStatus.PUBLISHED, topicId: { not: null } },
    _count: { _all: true },
  });
  const ids = groups.map(g => g.topicId!).filter(Boolean);
  if (!ids.length) return [];
  const topics = await db.topic.findMany({ where: { id: { in: ids } }, select: { id: true, slug: true, label: true, color: true } });
  const count = new Map(groups.map(g => [g.topicId, g._count._all]));
  return topics
    .map(t => ({ ...t, count: count.get(t.id) ?? 0 }))
    .sort((x, y) => y.count - x.count || x.label.localeCompare(y.label, 'vi'));
}

/** For the top of /shorts: the most watched shorts, and how many shorts, views and authors there are. */
export async function getShortsHighlightsAction(take = 5) {
  const where = { status: ArticleStatus.PUBLISHED };
  const [top, sum, authors] = await Promise.all([
    db.short.findMany({ where, orderBy: [{ viewCount: 'desc' }, { publishedAt: 'desc' }], take, select: FEED_SELECT }),
    db.short.aggregate({ where, _count: { _all: true }, _sum: { viewCount: true } }),
    db.short.groupBy({ by: ['authorId'], where }),
  ]);
  return { top: top.map(toFeed), shorts: sum._count._all, views: sum._sum.viewCount ?? 0, authors: authors.length };
}

/** One published short, for its page's metadata. */
export async function getPublishedShortAction(id: string) {
  const s = await db.short.findFirst({ where: { id, status: ArticleStatus.PUBLISHED }, select: FEED_SELECT });
  return s ? toFeed(s) : null;
}

/** The newest published shorts, for the "Shorts" row in the Explore feed. */
export async function getLatestShortsAction(take = 12) {
  return db.short.findMany({
    where: { status: ArticleStatus.PUBLISHED },
    orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
    take: Math.min(Math.max(take, 1), 24),
    select: {
      id: true, title: true, youtubeId: true, videoUrl: true, posterUrl: true, viewCount: true,
      author: { select: { name: true } },
    },
  });
}

export type RailShort = Awaited<ReturnType<typeof getLatestShortsAction>>[number];

/** The published shorts that sum up an article, newest first, for its page. */
export async function getArticleShortsAction(articleId: string) {
  return db.short.findMany({
    where: { articleId, status: ArticleStatus.PUBLISHED },
    orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
    take: 3,
    select: { id: true, title: true, youtubeId: true, videoUrl: true, posterUrl: true },
  });
}

export type ArticleShort = Awaited<ReturnType<typeof getArticleShortsAction>>[number];

/**
 * Who is watching: their id (null for a guest), which of these authors they follow (for the follow buttons), and
 * where they would post a short of their own (Studio for an admin, their Short page for a writer, null otherwise).
 */
export async function getShortsViewerAction(authorIds: string[]) {
  const session = await auth();
  const user = session?.user as { id?: string; role?: string; canWrite?: boolean } | undefined;
  const viewerId = user?.id ?? null;
  const postHref = user?.role === 'ADMIN' ? '/admin/shorts/new' : user?.canWrite ? '/write/shorts/new' : null;
  if (!viewerId || !authorIds.length) return { viewerId, postHref, following: [] as string[] };
  const rows = await db.follow.findMany({
    where: { followerId: viewerId, followingId: { in: [...new Set(authorIds)].slice(0, 100) } },
    select: { followingId: true },
  });
  return { viewerId, postHref, following: rows.map(r => r.followingId) };
}

/** Counted once the short has played for a few seconds (the feed calls this once per short per visit). */
export async function recordShortViewAction(id: string) {
  if (typeof id !== 'string' || id.length > 40) return;
  await db.short.updateMany({ where: { id, status: ArticleStatus.PUBLISHED }, data: { viewCount: { increment: 1 } } });
}

/* ---------- Studio (admins) and writers ---------- */

/*
 * Admins post and edit any short; writers (canWrite) post their own, which wait for an admin's review like their
 * articles: a writer's short is a draft or pending, and an admin publishes or rejects it.
 */

type Poster = { id: string; name: string | null; isAdmin: boolean };

/** The signed-in admin or writer, read from the database (the session's flags may be stale). */
async function requirePoster(): Promise<Poster> {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) throw new Error('Unauthorized');
  const u = await db.user.findUnique({ where: { id }, select: { id: true, name: true, role: true, canWrite: true } });
  if (!u || (u.role !== 'ADMIN' && !u.canWrite)) throw new Error('Unauthorized');
  return { id: u.id, name: u.name, isAdmin: u.role === 'ADMIN' };
}

async function requireAdmin() {
  const me = await requirePoster();
  if (!me.isAdmin) throw new Error('Unauthorized');
  return me;
}

export type ShortFormData = {
  /** A YouTube Short… */
  link?: string;
  /** …or a video uploaded through /api/upload/video, with its poster from /api/upload. */
  videoUrl?: string | null;
  posterUrl?: string | null;
  title: string;
  caption?: string;
  articleId?: string | null;
  topicId?: string | null;
  status: ArticleStatus;
};

type Result = { success: true; id: string } | { success: false; error: string };

const LIST_SELECT = {
  id: true, youtubeId: true, videoUrl: true, posterUrl: true, title: true, status: true, viewCount: true, createdAt: true, publishedAt: true,
  article: { select: { id: true, title: true, slug: true } },
  topic: { select: { label: true, color: true } },
  author: { select: { id: true, name: true } },
} as const;

/** Every short, the ones waiting for review first. */
export async function getAdminShortsAction() {
  await requireAdmin();
  const rows = await db.short.findMany({ orderBy: { createdAt: 'desc' }, select: LIST_SELECT });
  return [...rows.filter(r => r.status === ArticleStatus.PENDING), ...rows.filter(r => r.status !== ArticleStatus.PENDING)];
}

/** The signed-in writer's own shorts. */
export async function getMyShortsAction() {
  const me = await requirePoster();
  return db.short.findMany({ where: { authorId: me.id }, orderBy: { createdAt: 'desc' }, select: LIST_SELECT });
}

/** A short to edit: any for an admin, only their own for a writer. */
export async function getShortForEditAction(id: string) {
  const me = await requirePoster();
  return db.short.findFirst({
    where: me.isAdmin ? { id } : { id, authorId: me.id },
    select: {
      id: true, youtubeId: true, videoUrl: true, posterUrl: true, title: true, caption: true, status: true, topicId: true,
      author: { select: { id: true, name: true } },
      article: { select: { id: true, title: true, slug: true, topicId: true } },
    },
  });
}

/** Published articles whose title matches, to link a short to the one it sums up: a writer's own only. */
export async function searchArticlesForShortAction(query: string) {
  const me = await requirePoster();
  const q = query.trim();
  return db.article.findMany({
    where: {
      status: ArticleStatus.PUBLISHED,
      ...(me.isAdmin ? {} : { authorId: me.id }),
      ...(q ? { title: { contains: q, mode: 'insensitive' as const } } : {}),
    },
    orderBy: { publishedAt: 'desc' },
    take: 8,
    select: { id: true, title: true, slug: true, topicId: true, thumbnail: true },
  });
}

function revalidateShorts() {
  revalidatePath('/shorts');
  revalidatePath('/admin/shorts');
  revalidatePath('/write/shorts');
}

async function notifyAdmins(title: string, message: string) {
  const admins = await db.user.findMany({ where: { role: 'ADMIN' }, select: { id: true } });
  await Promise.allSettled(admins.map(a => createNotificationAction(a.id, NotificationType.ARTICLE_SUBMITTED, title, { message, link: '/admin/shorts' })));
}

export async function saveShortAction(data: ShortFormData, id?: string): Promise<Result> {
  let me: Poster;
  try { me = await requirePoster(); } catch { return { success: false, error: 'Bạn không có quyền.' }; }

  const videoUrl = data.videoUrl || null;
  const posterUrl = videoUrl ? data.posterUrl || null : null;
  let youtubeId: string | null = null;
  if (videoUrl) {
    if (!isUploadedUrl(videoUrl, 'videos')) return { success: false, error: 'Video không hợp lệ. Tải video lên lại.' };
    if (posterUrl && !isUploadedUrl(posterUrl, 'images')) return { success: false, error: 'Ảnh bìa không hợp lệ.' };
  } else {
    youtubeId = parseYouTubeId(data.link ?? '');
    if (!youtubeId) return { success: false, error: 'Link YouTube không hợp lệ. Dán link Short, ví dụ youtube.com/shorts/…' };
  }
  const title = data.title?.trim() ?? '';
  if (!title) return { success: false, error: 'Nhập tiêu đề cho Short.' };
  if (title.length > 150) return { success: false, error: 'Tiêu đề tối đa 150 ký tự.' };
  const caption = data.caption?.trim() || null;
  if (caption && caption.length > 500) return { success: false, error: 'Chú thích tối đa 500 ký tự.' };
  if (!Object.values(ArticleStatus).includes(data.status)) return { success: false, error: 'Trạng thái không hợp lệ.' };
  // A writer saves a draft or sends it for review; only an admin publishes.
  const status = me.isAdmin ? data.status : data.status === ArticleStatus.DRAFT ? ArticleStatus.DRAFT : ArticleStatus.PENDING;

  const old = id
    ? await db.short.findUnique({ where: { id }, select: { authorId: true, status: true, publishedAt: true, title: true } })
    : null;
  if (id && !old) return { success: false, error: 'Không tìm thấy Short.' };
  if (old && !me.isAdmin && old.authorId !== me.id) return { success: false, error: 'Bạn chỉ sửa được Short của mình.' };

  let topicId = data.topicId || null;
  const articleId = data.articleId || null;
  if (articleId) {
    const article = await db.article.findUnique({ where: { id: articleId }, select: { topicId: true, authorId: true } });
    if (!article) return { success: false, error: 'Không tìm thấy bài viết đã chọn.' };
    if (!me.isAdmin && article.authorId !== me.id) return { success: false, error: 'Chỉ gắn được bài viết của chính bạn.' };
    topicId ??= article.topicId;
  }

  const published = status === ArticleStatus.PUBLISHED;
  const fields = { youtubeId, videoUrl, posterUrl, title, caption, articleId, topicId, status };
  const saved = old && id
    ? await db.short.update({ where: { id }, data: { ...fields, publishedAt: published ? (old.publishedAt ?? new Date()) : old.publishedAt }, select: { id: true, authorId: true } })
    : await db.short.create({ data: { ...fields, authorId: me.id, publishedAt: published ? new Date() : null }, select: { id: true, authorId: true } });

  // Review: a writer's short waiting tells the admins; an admin publishing someone's short tells its author.
  if (status === ArticleStatus.PENDING && old?.status !== ArticleStatus.PENDING) {
    await notifyAdmins('Short mới chờ duyệt', `${me.name || 'Thành viên'} vừa gửi Short "${title}".`);
  }
  if (published && old && old.status !== ArticleStatus.PUBLISHED && saved.authorId !== me.id) {
    await createNotificationAction(saved.authorId, NotificationType.ARTICLE_APPROVED, `Short "${title}" đã được duyệt!`, {
      message: 'Short của bạn đã lên trang Shorts.', link: `/shorts/${saved.id}`,
    }).catch(() => null);
  }
  revalidateShorts();
  return { success: true, id: saved.id };
}

/** An admin turns down a writer's short; the writer can change it and send it again. */
export async function rejectShortAction(id: string): Promise<Result> {
  try { await requireAdmin(); } catch { return { success: false, error: 'Bạn không có quyền.' }; }
  const s = await db.short.update({ where: { id }, data: { status: ArticleStatus.REJECTED }, select: { id: true, title: true, authorId: true } }).catch(() => null);
  if (!s) return { success: false, error: 'Không tìm thấy Short.' };
  await createNotificationAction(s.authorId, NotificationType.ARTICLE_REJECTED, `Short "${s.title}" chưa được duyệt`, {
    message: 'Vui lòng xem lại video và nội dung, sửa rồi gửi lại.', link: `/write/shorts/${s.id}`,
  }).catch(() => null);
  revalidateShorts();
  return { success: true, id };
}

export async function deleteShortAction(id: string): Promise<Result> {
  let me: Poster;
  try { me = await requirePoster(); } catch { return { success: false, error: 'Bạn không có quyền.' }; }
  const { count } = await db.short.deleteMany({ where: me.isAdmin ? { id } : { id, authorId: me.id } });
  if (!count) return { success: false, error: 'Không tìm thấy Short.' };
  revalidateShorts();
  return { success: true, id };
}
