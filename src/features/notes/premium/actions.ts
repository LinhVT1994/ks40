'use server';

import { auth } from '@/auth';
import { db } from '@/lib/db';
import * as core from './server';
import type { NotesOrderPayment, NotesPendingOrder } from './server';

export type { NotesOrderPayment, NotesPendingOrder };

/* The signed-in member's Sổ note Premium orders; the rules live in ./server. */

async function activeUserId() {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  const user = await db.user.findUnique({ where: { id }, select: { status: true } });
  return user?.status === 'ACTIVE' ? id : null;
}

export async function createNotesOrderAction(plan: string) {
  const userId = await activeUserId();
  if (!userId) return { success: false as const, error: 'Bạn cần đăng nhập để nâng cấp' };
  return core.createNotesOrder(userId, plan);
}

/** The member's order still waiting for their transfer, if any. */
export async function getPendingNotesOrderAction() {
  const userId = await activeUserId();
  return userId ? core.pendingNotesOrder(userId) : null;
}

export async function reportNotesOrderAction(id: string) {
  const userId = await activeUserId();
  if (!userId) return { success: false as const, error: 'Bạn cần đăng nhập' };
  return core.reportNotesOrder(userId, id);
}

export async function cancelNotesOrderAction(id: string) {
  const userId = await activeUserId();
  if (!userId) return { success: false as const, error: 'Bạn cần đăng nhập' };
  return core.cancelNotesOrder(userId, id);
}
