'use server';

import { auth } from '@/auth';
import { db } from '@/lib/db';
import { ArticleStatus, Prisma } from '@prisma/client';
import { updateTag, revalidatePath } from 'next/cache';
import { isCoverPresetValue } from '@/lib/profile-covers';

export async function getPublicProfileAction(identifier: string) {
  // 1. Try finding by ID first (most stable)
  let user = await db.user.findUnique({
    where: { id: identifier },
    select: {
      id: true,
      name: true,
      username: true,
      image: true,
      coverImage: true,
      bio: true,
      websiteUrl: true,
      facebookUrl: true,
      instagramUrl: true,
      twitterUrl: true,
      linkedinUrl: true,
      githubUrl: true,
      youtubeUrl: true,
      tiktokUrl: true,
      createdAt: true,
      _count: {
        select: {
          articles: { where: { status: ArticleStatus.PUBLISHED } },
          products: { where: { status: 'PUBLISHED' } },
          followers: true,
        },
      },
    },
  });

  // 2. If not found, try finding by username
  if (!user) {
    user = await db.user.findUnique({
      where: { username: identifier },
      select: {
        id: true,
        name: true,
        username: true,
        image: true,
        coverImage: true,
        bio: true,
        websiteUrl: true,
        facebookUrl: true,
        instagramUrl: true,
        twitterUrl: true,
        linkedinUrl: true,
        githubUrl: true,
        youtubeUrl: true,
        tiktokUrl: true,
        createdAt: true,
        _count: {
          select: {
            articles: { where: { status: ArticleStatus.PUBLISHED } },
            products: { where: { status: 'PUBLISHED' } },
            followers: true,
          },
        },
      },
    });
  }

  if (!user) return null;

  const articles = await db.article.findMany({
    where: { authorId: user.id, status: ArticleStatus.PUBLISHED },
    orderBy: { publishedAt: 'desc' },
    select: {
      id: true, title: true, slug: true, summary: true,
      thumbnail: true, thumbnailPosition: true,
      topic: { select: { id: true, slug: true, label: true, emoji: true, color: true } },
      badges: true, readTime: true,
      viewCount: true, publishedAt: true,
      _count: { select: { likes: true, comments: true } },
    },
  });

  const totalViews = articles.reduce((s, a) => s + a.viewCount, 0);
  const totalLikes = articles.reduce((s, a) => s + a._count.likes, 0);

  return { user, articles, totalViews, totalLikes };
}

const ARTICLES_PER_PAGE = 9;

export type ProfileArticleSort = 'newest' | 'oldest' | 'views' | 'likes';

const PROFILE_SORTS: Record<ProfileArticleSort, Prisma.ArticleOrderByWithRelationInput[]> = {
  newest: [{ publishedAt: 'desc' }],
  oldest: [{ publishedAt: 'asc' }],
  views: [{ viewCount: 'desc' }, { publishedAt: 'desc' }],
  likes: [{ likes: { _count: 'desc' } }, { publishedAt: 'desc' }],
};

/** An author's published articles: pinned ones first (newest pin first), then the rest in the chosen order. */
export async function getProfileArticlesAction(userId: string, page: number = 1, limit: number = ARTICLES_PER_PAGE, sort: ProfileArticleSort = 'newest') {
  try {
    const skip = (page - 1) * limit;
    const order = PROFILE_SORTS[sort] ?? PROFILE_SORTS.newest;

    const [articles, total] = await Promise.all([
      db.article.findMany({
        where: { authorId: userId, status: ArticleStatus.PUBLISHED },
        orderBy: [{ pinnedAt: { sort: 'desc', nulls: 'last' } }, ...order, { id: 'asc' }],
        select: {
          id: true, title: true, slug: true, summary: true,
          thumbnail: true, thumbnailPosition: true,
          topic: { select: { id: true, slug: true, label: true, emoji: true, color: true } },
          badges: true, readTime: true,
          viewCount: true, publishedAt: true, pinnedAt: true,
          _count: { select: { likes: true, comments: true } },
        },
        skip,
        take: limit,
      }),
      db.article.count({ where: { authorId: userId, status: ArticleStatus.PUBLISHED } }),
    ]);

    return {
      success: true,
      data: articles,
      total,
      totalPages: Math.ceil(total / limit),
    };
  } catch (error) {
    console.error('Error fetching profile articles:', error);
    return { success: false, data: [], total: 0, totalPages: 0 };
  }
}

export async function updateProfileAction(data: {
  name?: string;
  bio?: string;
  username?: string;
  websiteUrl?: string;
  facebookUrl?: string;
  instagramUrl?: string;
  twitterUrl?: string;
  linkedinUrl?: string;
  githubUrl?: string;
  youtubeUrl?: string;
  tiktokUrl?: string;
  image?: string;
}) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { success: false, error: 'Unauthorized' };

  // Validate + normalize username nếu có
  if (data.username !== undefined) {
    const raw = data.username.trim().toLowerCase();
    if (raw === '') {
      data.username = undefined; // bỏ qua, không xóa username
    } else {
      if (!/^[a-z0-9_-]{3,30}$/.test(raw)) {
        return { success: false, error: 'Username chỉ gồm chữ thường, số, dấu _ hoặc -, từ 3–30 ký tự' };
      }
      // Kiểm tra unique (loại trừ chính user)
      const existing = await db.user.findUnique({ where: { username: raw }, select: { id: true } });
      if (existing && existing.id !== userId) {
        return { success: false, error: 'Username này đã được sử dụng' };
      }
      data.username = raw;
    }
  }

  try {
    const user = await db.user.update({
      where: { id: userId },
      data,
    });
    updateTag('author-info');
    revalidatePath(`/@${user.username || user.id}`);
    return { success: true, user };
  } catch {
    return { success: false, error: 'Lỗi cập nhật hồ sơ' };
  }
}

/** Set the profile cover to a preset, or pass null to reset to the default. Uploads go through /api/upload/cover. */
export async function setProfileCoverAction(value: string | null) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { success: false, error: 'Unauthorized' };

  if (value !== null && !isCoverPresetValue(value)) {
    return { success: false, error: 'Ảnh bìa không hợp lệ' };
  }

  try {
    const user = await db.user.update({
      where: { id: userId },
      data: { coverImage: value },
      select: { id: true, username: true },
    });
    revalidatePath('/me');
    revalidatePath(`/@${user.username || user.id}`);
    return { success: true };
  } catch {
    return { success: false, error: 'Lỗi cập nhật ảnh bìa' };
  }
}
