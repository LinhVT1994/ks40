import 'server-only';
import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';

/** Days a writer can look back over on the analytics page. */
export const ANALYTICS_RANGES = [7, 30, 90] as const;
export type AnalyticsRange = (typeof ANALYTICS_RANGES)[number];

const TZ = 'Asia/Ho_Chi_Minh';
const DAY_MS = 86_400_000;

export type ArticlePerformance = {
  id: string;
  title: string;
  slug: string;
  topic: { label: string; color: string | null };
  publishedAt: Date | null;
  pinned: boolean;
  /** Within the range, from anonymous page views. */
  views: number;
  visitors: number;
  /** Accounts created within the range whose last article read before signing up (within 7 days) was this one. */
  signups: number;
  likes: number;
  comments: number;
  bookmarks: number;
  /** All time. */
  totalViews: number;
  readers: number;
  /** Share of readers who reached the end (progress ≥ 90%), 0–1; null without readers. */
  completion: number | null;
  rating: number | null;
  ratingCount: number;
};

export type WriterAnalytics = {
  days: AnalyticsRange;
  /** Set when the page is narrowed to one article. */
  focus: ArticlePerformance | null;
  totals: { views: number; visitors: number; signups: number; likes: number; comments: number; bookmarks: number; previousViews: number };
  daily: { date: string; label: string; views: number; visitors: number }[];
  articles: ArticlePerformance[];
  referrers: { host: string; visits: number }[];
  devices: { device: string; views: number }[];
};

/** 'YYYY-MM-DD' of an instant in Vietnam time. */
const dayKey = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);

/**
 * Performance of a writer's published articles over the last `days` days, optionally narrowed to one article.
 * Views come from PageView rows on /article/<slug> (anonymous tracking), so they start when tracking started;
 * `totalViews` is the article's all-time counter.
 */
export async function getWriterAnalytics(userId: string, days: AnalyticsRange, articleId?: string): Promise<WriterAnalytics | null> {
  const rows = await db.article.findMany({
    where: { authorId: userId, status: 'PUBLISHED' },
    select: {
      id: true, title: true, slug: true, publishedAt: true, pinnedAt: true, viewCount: true,
      topic: { select: { label: true, color: true } },
    },
  });
  if (articleId && !rows.some(a => a.id === articleId)) return null;

  const scope = articleId ? rows.filter(a => a.id === articleId) : rows;
  const ids = scope.map(a => a.id);
  const paths = scope.map(a => `/article/${a.slug}`);

  const now = new Date();
  const todayKey = dayKey(now);
  // Midnight Vietnam time at the start of the range, and the same span before it for comparison.
  const since = new Date(new Date(`${todayKey}T00:00:00+07:00`).getTime() - (days - 1) * DAY_MS);
  const before = new Date(since.getTime() - days * DAY_MS);

  const empty = paths.length === 0;
  const inPaths = empty ? Prisma.sql`FALSE` : Prisma.sql`"path" IN (${Prisma.join(paths)})`;
  const inRange = { gte: since };

  const [perPath, dailyRows, visitorRow, previous, referrerRows, deviceRows, likes, comments, bookmarks, reads, ratings, signupRows] = await Promise.all([
    db.$queryRaw<{ path: string; views: bigint; visitors: bigint }[]>`
      SELECT "path", COUNT(*) AS views, COUNT(DISTINCT "visitorId") AS visitors
      FROM "PageView" WHERE ${inPaths} AND "createdAt" >= ${since} GROUP BY 1`,
    db.$queryRaw<{ day: string; views: bigint; visitors: bigint }[]>`
      SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${TZ}, 'YYYY-MM-DD') AS day,
             COUNT(*) AS views, COUNT(DISTINCT "visitorId") AS visitors
      FROM "PageView" WHERE ${inPaths} AND "createdAt" >= ${since} GROUP BY 1`,
    db.$queryRaw<{ n: bigint }[]>`SELECT COUNT(DISTINCT "visitorId") AS n FROM "PageView" WHERE ${inPaths} AND "createdAt" >= ${since}`,
    db.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*) AS n FROM "PageView" WHERE ${inPaths} AND "createdAt" >= ${before} AND "createdAt" < ${since}`,
    db.$queryRaw<{ host: string; visits: bigint }[]>`
      SELECT "referrer" AS host, COUNT(*) AS visits FROM "PageView"
      WHERE ${inPaths} AND "createdAt" >= ${since} AND "referrer" IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 6`,
    db.$queryRaw<{ device: string; views: bigint }[]>`
      SELECT "device", COUNT(*) AS views FROM "PageView" WHERE ${inPaths} AND "createdAt" >= ${since} GROUP BY 1 ORDER BY 2 DESC`,
    db.like.groupBy({ by: ['articleId'], where: { articleId: { in: ids }, createdAt: inRange }, _count: { _all: true } }),
    db.comment.groupBy({ by: ['articleId'], where: { articleId: { in: ids }, createdAt: inRange, status: 'VISIBLE' }, _count: { _all: true } }),
    db.bookmark.groupBy({ by: ['articleId'], where: { articleId: { in: ids }, createdAt: inRange }, _count: { _all: true } }),
    db.readHistory.findMany({ where: { articleId: { in: ids } }, select: { articleId: true, progress: true } }),
    db.articleRating.groupBy({ by: ['articleId'], where: { articleId: { in: ids } }, _avg: { score: true }, _count: { _all: true } }),
    // Signups credited to an article: for each account created in the range, the last article its browser read
    // (anonymously, up to 7 days before signing up). The same browser id links the reads to the account.
    db.$queryRaw<{ path: string; signups: bigint }[]>`
      WITH joined AS (
        SELECT DISTINCT pv."visitorId", u.id AS uid, u."createdAt" AS at
        FROM "User" u JOIN "PageView" pv ON pv."userId" = u.id
        WHERE u."createdAt" >= ${since}
      ), last_read AS (
        SELECT DISTINCT ON (j.uid) j.uid, p."path"
        FROM joined j JOIN "PageView" p ON p."visitorId" = j."visitorId"
        WHERE p."path" LIKE '/article/%' AND p."createdAt" < j.at AND p."createdAt" >= j.at - INTERVAL '7 days'
        ORDER BY j.uid, p."createdAt" DESC
      )
      SELECT "path", COUNT(*) AS signups FROM last_read WHERE ${inPaths} GROUP BY 1`,
  ]);

  const byPath = new Map(perPath.map(r => [r.path, r]));
  const signupMap = new Map(signupRows.map(r => [r.path, Number(r.signups)]));
  const count = (list: { articleId: string; _count: { _all: number } }[]) => new Map(list.map(r => [r.articleId, r._count._all]));
  const likeMap = count(likes), commentMap = count(comments), bookmarkMap = count(bookmarks);
  const ratingMap = new Map(ratings.map(r => [r.articleId, r]));
  const readMap = new Map<string, { readers: number; done: number }>();
  for (const r of reads) {
    const m = readMap.get(r.articleId) ?? { readers: 0, done: 0 };
    m.readers++; if (r.progress >= 0.9) m.done++;
    readMap.set(r.articleId, m);
  }

  const articles: ArticlePerformance[] = scope.map(a => {
    const pv = byPath.get(`/article/${a.slug}`);
    const read = readMap.get(a.id);
    const rating = ratingMap.get(a.id);
    return {
      id: a.id, title: a.title, slug: a.slug, topic: a.topic, publishedAt: a.publishedAt, pinned: !!a.pinnedAt,
      views: Number(pv?.views ?? 0), visitors: Number(pv?.visitors ?? 0),
      signups: signupMap.get(`/article/${a.slug}`) ?? 0,
      likes: likeMap.get(a.id) ?? 0, comments: commentMap.get(a.id) ?? 0, bookmarks: bookmarkMap.get(a.id) ?? 0,
      totalViews: a.viewCount,
      readers: read?.readers ?? 0,
      completion: read?.readers ? read.done / read.readers : null,
      rating: rating?._avg.score ?? null, ratingCount: rating?._count._all ?? 0,
    };
  }).sort((x, y) => y.views - x.views || y.totalViews - x.totalViews);

  const dailyMap = new Map(dailyRows.map(r => [r.day, r]));
  const daily = Array.from({ length: days }, (_, i) => {
    const key = dayKey(new Date(since.getTime() + i * DAY_MS + DAY_MS / 2));
    const r = dailyMap.get(key);
    const [, m, d] = key.split('-');
    return { date: key, label: `${d}/${m}`, views: Number(r?.views ?? 0), visitors: Number(r?.visitors ?? 0) };
  });

  const sum = (k: 'views' | 'signups' | 'likes' | 'comments' | 'bookmarks') => articles.reduce((n, a) => n + a[k], 0);

  return {
    days,
    focus: articleId ? articles[0] ?? null : null,
    totals: {
      views: sum('views'), visitors: Number(visitorRow[0]?.n ?? 0),
      signups: sum('signups'),
      likes: sum('likes'), comments: sum('comments'), bookmarks: sum('bookmarks'),
      previousViews: Number(previous[0]?.n ?? 0),
    },
    daily,
    articles,
    referrers: referrerRows.map(r => ({ host: r.host, visits: Number(r.visits) })),
    devices: deviceRows.map(r => ({ device: r.device, views: Number(r.views) })),
  };
}
