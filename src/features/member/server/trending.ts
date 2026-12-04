import 'server-only';
import { db } from '@/lib/db';

export type TrendingAuthor = {
  id: string;
  name: string;
  username: string | null;
  image: string | null;
  followers: number;
  articles: number;
  /** Views of their articles over the last 30 days. */
  recentViews: number;
  isFollowing: boolean;
};

/**
 * Writers whose articles were read most over the last 30 days (tracked page views), then by all-time article views.
 */
export async function getTrendingAuthors(viewerId?: string, limit = 5): Promise<TrendingAuthor[]> {
  const rows = await db.$queryRaw<{
    id: string; name: string | null; username: string | null; image: string | null;
    followers: bigint; articles: bigint; recent: bigint;
  }[]>`
    WITH pub AS (
      SELECT "authorId", COUNT(*) AS articles, SUM("viewCount") AS total
      FROM "Article" WHERE status = 'PUBLISHED' GROUP BY 1
    ), recent AS (
      SELECT a."authorId", COUNT(*) AS views
      FROM "PageView" pv JOIN "Article" a ON pv."path" = '/article/' || a.slug
      WHERE a.status = 'PUBLISHED' AND pv."createdAt" >= now() - INTERVAL '30 days'
      GROUP BY 1
    )
    SELECT u.id, u.name, u.username, u.image, p.articles,
           COALESCE(r.views, 0) AS recent,
           (SELECT COUNT(*) FROM "Follow" f WHERE f."followingId" = u.id) AS followers
    FROM pub p JOIN "User" u ON u.id = p."authorId"
    LEFT JOIN recent r ON r."authorId" = u.id
    ORDER BY recent DESC, p.total DESC
    LIMIT ${limit}`;

  const followed = viewerId && rows.length
    ? new Set((await db.follow.findMany({
        where: { followerId: viewerId, followingId: { in: rows.map(r => r.id) } },
        select: { followingId: true },
      })).map(f => f.followingId))
    : new Set<string>();

  return rows.map(r => ({
    id: r.id, name: r.name ?? r.username ?? 'Tác giả', username: r.username, image: r.image,
    followers: Number(r.followers), articles: Number(r.articles), recentViews: Number(r.recent),
    isFollowing: followed.has(r.id),
  }));
}
