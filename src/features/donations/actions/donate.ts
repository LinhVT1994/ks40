'use server';

import { auth } from '@/auth';
import { db } from '@/lib/db';
import * as core from '../server/core';
import type { DonationPayment } from '../server/core';

export type { DonationPayment };

/* The signed-in reader's donations; the rules live in ../server/core. */

async function activeUserId() {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  const user = await db.user.findUnique({ where: { id }, select: { status: true } });
  return user?.status === 'ACTIVE' ? id : null;
}

export async function createDonationAction(input: { recipientId: string; articleId?: string | null; amount: number; message?: string; anonymous?: boolean }) {
  const userId = await activeUserId();
  if (!userId) return { success: false as const, error: 'Bạn cần đăng nhập để ủng hộ tác giả' };
  return core.createDonation(userId, input);
}

/** A donation to this author still waiting for the reader's transfer, if any. */
export async function getPendingDonationAction(recipientId: string) {
  const userId = await activeUserId();
  return userId ? core.pendingDonation(userId, recipientId) : null;
}

export async function reportDonationAction(id: string) {
  const userId = await activeUserId();
  if (!userId) return { success: false as const, error: 'Bạn cần đăng nhập' };
  return core.reportDonation(userId, id);
}

export async function cancelDonationAction(id: string) {
  const userId = await activeUserId();
  if (!userId) return { success: false as const, error: 'Bạn cần đăng nhập' };
  return core.cancelDonation(userId, id);
}
