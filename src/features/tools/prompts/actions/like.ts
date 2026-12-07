'use server';

import { ArticleStatus } from '@prisma/client';
import { auth } from '@/auth';
import { db } from '@/lib/db';

/** Likes or unlikes a published prompt for the signed-in member; returns the new state and count. */
export async function togglePromptLikeAction(promptId: string): Promise<{ success: true; liked: boolean; count: number } | { success: false; error: string }> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { success: false, error: 'Đăng nhập để thích prompt.' };
  if (typeof promptId !== 'string' || promptId.length > 40) return { success: false, error: 'Không tìm thấy prompt.' };
  const prompt = await db.prompt.findFirst({ where: { id: promptId, status: ArticleStatus.PUBLISHED }, select: { id: true } });
  if (!prompt) return { success: false, error: 'Không tìm thấy prompt.' };

  const key = { userId_promptId: { userId, promptId } };
  const existing = await db.promptLike.findUnique({ where: key, select: { userId: true } });
  if (existing) await db.promptLike.delete({ where: key });
  else await db.promptLike.create({ data: { userId, promptId } }).catch(() => null); // a double click races: already liked
  const count = await db.promptLike.count({ where: { promptId } });
  return { success: true, liked: !existing, count };
}
