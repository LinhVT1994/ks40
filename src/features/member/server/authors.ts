import 'server-only';

import { ArticleStatus, Prisma, UserStatus } from '@prisma/client';
import { db } from '@/lib/db';

export type AuthorSort = 'popular' | 'articles' | 'newest';
export const AUTHOR_SORTS: { id: AuthorSort; label: string }[] = [
  { id: 'popular', label: 'Nổi bật' },
  { id: 'articles', label: 'Nhiều bài' },
  { id: 'newest', label: 'Mới tham gia' },
];
export const AUTHORS_PER_PAGE = 24;

export type AuthorCard = {
  id: string;
  name: string;
  username: string | null;
  image: string | null;
  bio: string | null;
  articles: number;
  products: number;
  followers: number;
  topics: string[];
  isFollowing: boolean;
};

/**
 * Public directory of authors: active accounts with at least one published article or product.
 * Readers who never published are left out, so signing up never makes someone listed.
 */
export async function getAuthors({ q = '', sort = 'popular', page = 1, viewerId }: {
  q?: string; sort?: AuthorSort; page?: number; viewerId?: string;
}): Promise<{ authors: AuthorCard[]; total: number; pages: number }> {
  const query = q.trim().replace(/^@/, '').slice(0, 80);
  const where: Prisma.UserWhereInput = {
    status: UserStatus.ACTIVE,
    OR: [
      { articles: { some: { status: ArticleStatus.PUBLISHED } } },
      { products: { some: { status: 'PUBLISHED' } } },
    ],
    ...(query && {
      AND: [{ OR: [
        { name: { contains: query, mode: 'insensitive' } },
        { username: { contains: query, mode: 'insensitive' } },
      ] }],
    }),
  };
  const orderBy: Prisma.UserOrderByWithRelationInput[] =
    sort === 'newest' ? [{ createdAt: 'desc' }]
    : sort === 'articles' ? [{ articles: { _count: 'desc' } }, { createdAt: 'desc' }]
    : [{ followers: { _count: 'desc' } }, { articles: { _count: 'desc' } }, { createdAt: 'desc' }];

  const safePage = Math.max(1, Math.floor(page) || 1);
  const [total, users] = await Promise.all([
    db.user.count({ where }),
    db.user.findMany({
      where, orderBy,
      skip: (safePage - 1) * AUTHORS_PER_PAGE,
      take: AUTHORS_PER_PAGE,
      select: {
        id: true, name: true, username: true, image: true, bio: true,
        _count: { select: {
          articles: { where: { status: ArticleStatus.PUBLISHED } },
          products: { where: { status: 'PUBLISHED' } },
          followers: true,
        } },
      },
    }),
  ]);

  const ids = users.map(u => u.id);
  const [topicRows, follows] = await Promise.all([
    ids.length
      ? db.article.groupBy({ by: ['authorId', 'topicId'], where: { authorId: { in: ids }, status: ArticleStatus.PUBLISHED }, _count: { _all: true } })
      : Promise.resolve([]),
    viewerId && ids.length
      ? db.follow.findMany({ where: { followerId: viewerId, followingId: { in: ids } }, select: { followingId: true } })
      : Promise.resolve([]),
  ]);
  const topicLabels = new Map(
    (await db.topic.findMany({ where: { id: { in: [...new Set(topicRows.map(r => r.topicId))] } }, select: { id: true, label: true } }))
      .map(t => [t.id, t.label]),
  );
  const followed = new Set(follows.map(f => f.followingId));

  return {
    total,
    pages: Math.max(1, Math.ceil(total / AUTHORS_PER_PAGE)),
    authors: users.map(u => ({
      id: u.id, name: u.name, username: u.username, image: u.image, bio: u.bio,
      articles: u._count.articles, products: u._count.products, followers: u._count.followers,
      // The author's three most-written topics.
      topics: topicRows.filter(r => r.authorId === u.id)
        .sort((a, b) => b._count._all - a._count._all)
        .slice(0, 3)
        .map(r => topicLabels.get(r.topicId))
        .filter((l): l is string => !!l),
      isFollowing: followed.has(u.id),
    })),
  };
}
