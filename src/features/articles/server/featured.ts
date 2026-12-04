import 'server-only';

import { cache } from 'react';
import { ArticleAudience, ArticleStatus } from '@prisma/client';
import { db } from '@/lib/db';
import { auth } from '@/auth';
import type { ArticleCard } from '@/features/articles/actions/article';

function getAudienceFilter(role?: string): ArticleAudience[] {
  if (role === 'ADMIN')   return ['PUBLIC', 'MEMBERS', 'PREMIUM', 'PRIVATE'];
  if (role === 'PREMIUM') return ['PUBLIC', 'MEMBERS', 'PREMIUM'];
  if (role === 'MEMBER')  return ['PUBLIC', 'MEMBERS'];
  return ['PUBLIC'];
}

/**
 * Articles for the "Nổi bật" strip: anything badged FEATURED comes first, then the rest
 * ranked by engagement (views, likes, comments, bookmarks) with a gentle age decay so it doesn't freeze.
 * Cached per request so the strip and the feed below (which leaves these out) see the same picks.
 */
export const getFeaturedArticles = cache(async (limit: number = 4): Promise<ArticleCard[]> => {
  const session = await auth();
  const role = (session?.user as { role?: string })?.role;
  const rows = await db.article.findMany({
    where: { status: ArticleStatus.PUBLISHED, audience: { in: getAudienceFilter(role) } },
    orderBy: { publishedAt: 'desc' },
    take: 80,
    select: {
      id: true, title: true, slug: true, summary: true,
      thumbnail: true, thumbnailPosition: true, cover: true, coverPosition: true,
      topic: { select: { id: true, slug: true, label: true, emoji: true, color: true, parentId: true, parent: { select: { id: true, slug: true, label: true } } } },
      audience: true, badges: true,
      readTime: true, viewCount: true, publishedAt: true,
      author: { select: { id: true, name: true, image: true, username: true } },
      _count: { select: { likes: true, comments: true, bookmarks: true } },
    },
  });
  const now = Date.now();
  const score = (a: (typeof rows)[number]) => {
    const ageDays = (now - new Date(a.publishedAt ?? now).getTime()) / 86_400_000;
    const engagement = a.viewCount / 50 + a._count.likes * 4 + a._count.comments * 6 + a._count.bookmarks * 5;
    const featured = (a.badges as string[]).includes('FEATURED') ? 1_000_000 : 0;
    return featured + (engagement + 1) / Math.pow(ageDays / 30 + 1, 0.6);
  };
  return rows
    .map(a => ({ a, s: score(a) }))
    .sort((x, y) => y.s - x.s)
    .slice(0, limit)
    .map(({ a }) => a as unknown as ArticleCard);
});
