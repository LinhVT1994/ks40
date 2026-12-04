'use server';

import { auth } from '@/auth';
import { db } from '@/lib/db';
import { CommentStatus } from '@prisma/client';
import { postComment } from '@/features/articles/server/comments';


export type CommentWithAuthor = {
  id: string;
  content: string;
  images: string[];
  createdAt: Date;
  parentId: string | null;
  author: { id: string; name: string; image: string | null; username: string | null };
  replies: CommentWithAuthor[];
  replyCount: number;
  repliesLoaded: boolean;
  likeCount: number;
  dislikeCount: number;
  isLiked: boolean;
  isDisliked: boolean;
};

export async function getCommentsAction(articleId: string): Promise<CommentWithAuthor[]> {
  const session = await auth();
  const userId  = session?.user?.id;

  const comments = await db.comment.findMany({
    where:   { articleId, status: CommentStatus.VISIBLE, parentId: null },
    orderBy: { createdAt: 'desc' },
    include: {
      author:  { select: { id: true, name: true, image: true, username: true } },
      likes:   { select: { userId: true, type: true } },
      _count:  { select: { replies: { where: { status: CommentStatus.VISIBLE } } } },
    },
  });

  const mapComment = (c: any): CommentWithAuthor => {
    const likes: { userId: string; type: 'LIKE' | 'DISLIKE' }[] = c.likes ?? [];
    return {
      id:            c.id,
      content:       c.content,
      images:        c.images ?? [],
      createdAt:     c.createdAt,
      parentId:      c.parentId,
      author:        c.author,
      replies:       [],
      replyCount:    c._count?.replies ?? 0,
      repliesLoaded: false,
      likeCount:     likes.filter(l => l.type === 'LIKE').length,
      dislikeCount:  likes.filter(l => l.type === 'DISLIKE').length,
      isLiked:       !!userId && likes.some(l => l.userId === userId && l.type === 'LIKE'),
      isDisliked:    !!userId && likes.some(l => l.userId === userId && l.type === 'DISLIKE'),
    };
  };

  return comments.map(mapComment);
}

export async function getRepliesAction(commentId: string): Promise<CommentWithAuthor[]> {
  const session = await auth();
  const userId  = session?.user?.id;

  const replies = await db.comment.findMany({
    where:   { parentId: commentId, status: CommentStatus.VISIBLE },
    orderBy: { createdAt: 'asc' },
    include: {
      author: { select: { id: true, name: true, image: true, username: true } },
      likes:  { select: { userId: true, type: true } },
    },
  });

  return replies.map((r: any) => {
    const likes: { userId: string; type: 'LIKE' | 'DISLIKE' }[] = r.likes ?? [];
    return {
      id:            r.id,
      content:       r.content,
      images:        r.images ?? [],
      createdAt:     r.createdAt,
      parentId:      r.parentId,
      author:        r.author,
      replies:       [],
      replyCount:    0,
      repliesLoaded: true,
      likeCount:     likes.filter(l => l.type === 'LIKE').length,
      dislikeCount:  likes.filter(l => l.type === 'DISLIKE').length,
      isLiked:       !!userId && likes.some(l => l.userId === userId && l.type === 'LIKE'),
      isDisliked:    !!userId && likes.some(l => l.userId === userId && l.type === 'DISLIKE'),
    };
  });
}

export async function createCommentAction(
  articleId: string,
  content: string,
  parentId?: string,
  images: string[] = [],
): Promise<{ success: boolean; error?: string; comment?: CommentWithAuthor }> {
  if (typeof articleId !== 'string' || !/^[a-z0-9]{10,32}$/i.test(articleId)) {
    return { success: false, error: 'Bài viết không hợp lệ.' };
  }
  if (parentId !== undefined && (typeof parentId !== 'string' || !/^[a-z0-9]{10,32}$/i.test(parentId))) {
    return { success: false, error: 'Bình luận gốc không hợp lệ.' };
  }
  if (typeof content !== 'string') {
    return { success: false, error: 'Nội dung không hợp lệ.' };
  }

  const session = await auth();
  const userId  = session?.user?.id;
  if (!userId) return { success: false, error: 'Bạn cần đăng nhập để bình luận.' };

  // Shared with the MCP connector: same checks, same notifications.
  const res = await postComment({ id: userId, name: (session.user as { name?: string }).name ?? null }, articleId, content, parentId, images);
  if (!res.ok) return { success: false, error: res.error };
  const { comment } = res;
  const cleanImages = comment.images;

  return {
    success: true,
    comment: {
      ...comment,
      images:        cleanImages,
      replies:       [],
      replyCount:    0,
      repliesLoaded: true,
      likeCount:     0,
      dislikeCount:  0,
      isLiked:       false,
      isDisliked:    false,
    } as unknown as CommentWithAuthor,
  };
}

export async function toggleCommentLikeAction(
  commentId: string,
  type: 'LIKE' | 'DISLIKE',
): Promise<{ success: boolean; likeCount: number; dislikeCount: number; isLiked: boolean; isDisliked: boolean }> {
  const session = await auth();
  const userId  = session?.user?.id;
  if (!userId) return { success: false, likeCount: 0, dislikeCount: 0, isLiked: false, isDisliked: false };

  const existing = await db.commentLike.findUnique({ where: { commentId_userId: { commentId, userId } } });

  if (existing) {
    if (existing.type === type) {
      // Toggle off
      await db.commentLike.delete({ where: { commentId_userId: { commentId, userId } } });
    } else {
      // Switch type
      await db.commentLike.update({ where: { commentId_userId: { commentId, userId } }, data: { type } });
    }
  } else {
    await db.commentLike.create({ data: { commentId, userId, type } });
  }

  const [likeCount, dislikeCount] = await Promise.all([
    db.commentLike.count({ where: { commentId, type: 'LIKE' } }),
    db.commentLike.count({ where: { commentId, type: 'DISLIKE' } }),
  ]);

  const updated = await db.commentLike.findUnique({ where: { commentId_userId: { commentId, userId } } });
  return {
    success:     true,
    likeCount,
    dislikeCount,
    isLiked:     updated?.type === 'LIKE',
    isDisliked:  updated?.type === 'DISLIKE',
  };
}

export async function deleteCommentAction(commentId: string): Promise<{ success: boolean }> {
  const session = await auth();
  const userId  = session?.user?.id;
  if (!userId) return { success: false };

  const comment = await db.comment.findUnique({ where: { id: commentId } });
  if (!comment) return { success: false };

  const role    = (session?.user as { role?: string })?.role;
  const isOwner = comment.authorId === userId;
  const isAdmin = role === 'ADMIN';

  if (!isOwner && !isAdmin) return { success: false };

  await db.comment.delete({ where: { id: commentId } });
  return { success: true };
}
