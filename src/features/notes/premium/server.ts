import 'server-only';

import { randomInt } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db';
import { createNotificationAction } from '@/lib/notifications';
import { formatVnd, generatePaymentCode, type PaymentAccount } from '@/features/consultations/lib/payment';
import { getPaymentAccount } from '@/features/consultations/server/core';
import { MAX_OPEN_NOTES_ORDERS, NOTES_ORDER_HOLD_HOURS, NOTES_PLANS, isNotesPlan, isNotesPremium, type NotesPlanKey } from './plan';

/*
 * Sổ note Premium bought by transfer, as donations are: the member transfers to the system account with an "LP…" code,
 * an admin matches it against the bank statement (/admin/payments?queue=notes), and confirming moves the member's
 * User.notesPremiumUntil on by the plan's days.
 */

export type Result<T = object> = ({ success: true } & T) | { success: false; error: string };

export type NotesOrderPayment = { code: string; amount: number; account: PaymentAccount; holdUntil: string | null; reported: boolean };
export type NotesPendingOrder = { id: string; plan: NotesPlanKey; payment: NotesOrderPayment };

const STALE_REASON = 'Quá hạn chuyển khoản';

/** Drop orders nobody reported a transfer for in time. Cheap enough to run on every read. */
export async function releaseStaleNotesOrders() {
  await db.notesPlanOrder.updateMany({
    where: { status: 'AWAITING_PAYMENT', paymentReportedAt: null, createdAt: { lt: new Date(Date.now() - NOTES_ORDER_HOLD_HOURS * 3600_000) } },
    data: { status: 'CANCELLED', cancelReason: STALE_REASON },
  });
}

const holdUntil = (createdAt: Date) => new Date(createdAt.getTime() + NOTES_ORDER_HOLD_HOURS * 3600_000).toISOString();

export const refreshNotesPremium = () => { revalidatePath('/admin/payments'); revalidatePath('/notes', 'layout'); };

export async function createNotesOrder(userId: string, plan: unknown): Promise<Result<NotesPendingOrder>> {
  if (!isNotesPlan(plan)) return { success: false, error: 'Gói không hợp lệ' };
  const account = await getPaymentAccount();
  if (!account) return { success: false, error: 'Hệ thống tạm thời chưa nhận chuyển khoản. Hãy thử lại sau.' };

  await releaseStaleNotesOrders();
  const open = await db.notesPlanOrder.count({ where: { userId, status: 'AWAITING_PAYMENT', paymentReportedAt: null } });
  if (open >= MAX_OPEN_NOTES_ORDERS) return { success: false, error: `Bạn đang có ${open} đơn chờ chuyển khoản. Hãy chuyển hoặc hủy bớt trước.` };

  const amount = NOTES_PLANS[plan].price;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const o = await db.notesPlanOrder.create({
        data: { userId, plan, amount, paymentCode: generatePaymentCode(randomInt, 'LP') },
        select: { id: true, paymentCode: true, createdAt: true },
      });
      return { success: true, id: o.id, plan, payment: { code: o.paymentCode, amount, account, reported: false, holdUntil: holdUntil(o.createdAt) } };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') continue;
      throw err;
    }
  }
  return { success: false, error: 'Không tạo được đơn, hãy thử lại' };
}

/** The member's latest order still waiting for their transfer (or reported, still being checked), to pick it up again. */
export async function pendingNotesOrder(userId: string): Promise<NotesPendingOrder | null> {
  await releaseStaleNotesOrders();
  const o = await db.notesPlanOrder.findFirst({
    where: { userId, status: 'AWAITING_PAYMENT' },
    orderBy: { createdAt: 'desc' },
    select: { id: true, plan: true, amount: true, paymentCode: true, paymentReportedAt: true, createdAt: true },
  });
  if (!o) return null;
  const account = await getPaymentAccount();
  if (!account) return null;
  return { id: o.id, plan: o.plan, payment: { code: o.paymentCode, amount: o.amount, account, reported: !!o.paymentReportedAt, holdUntil: o.paymentReportedAt ? null : holdUntil(o.createdAt) } };
}

/** The member says they've transferred: it no longer expires and admins are asked to check. */
export async function reportNotesOrder(userId: string, id: string): Promise<Result<{ late: boolean }>> {
  const o = await db.notesPlanOrder.findUnique({ where: { id }, select: { userId: true, status: true, paymentCode: true, paymentReportedAt: true, amount: true } });
  if (!o || o.userId !== userId) return { success: false, error: 'Không tìm thấy đơn' };
  if (o.paymentReportedAt) return { success: true, late: false };
  if (o.status !== 'AWAITING_PAYMENT' && o.status !== 'CANCELLED') return { success: false, error: 'Đơn này không còn chờ chuyển khoản' };
  await db.notesPlanOrder.updateMany({ where: { id, paymentReportedAt: null }, data: { paymentReportedAt: new Date() } });
  const admins = await db.user.findMany({ where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true } });
  for (const a of admins) void createNotificationAction(a.id, 'SYSTEM', 'Có đơn Sổ note Premium báo đã chuyển khoản', { message: `${o.paymentCode} · ${formatVnd(o.amount)}`, link: '/admin/payments?queue=notes' });
  refreshNotesPremium();
  return { success: true, late: o.status === 'CANCELLED' };
}

/** Only an order not yet reported as transferred can be cancelled. */
export async function cancelNotesOrder(userId: string, id: string): Promise<Result> {
  const updated = await db.notesPlanOrder.updateMany({
    where: { id, userId, status: 'AWAITING_PAYMENT', paymentReportedAt: null },
    data: { status: 'CANCELLED', cancelReason: 'Bạn đã hủy' },
  });
  if (updated.count === 0) return { success: false, error: 'Đơn này không hủy được' };
  return { success: true };
}

/**
 * A member's plan as the notebook shows it: Premium or Free, and when paid Premium ends (none for role PREMIUM/ADMIN,
 * whose is for good). `lapsed` is a paid Premium that has run out.
 */
export async function getNotesPlan(userId: string): Promise<{ premium: boolean; forever: boolean; until: string | null; lapsed: boolean }> {
  const u = await db.user.findUnique({ where: { id: userId }, select: { role: true, notesPremiumUntil: true } });
  const forever = u?.role === 'PREMIUM' || u?.role === 'ADMIN';
  const premium = isNotesPremium(u);
  const until = !forever && u?.notesPremiumUntil ? u.notesPremiumUntil.toISOString() : null;
  return { premium, forever, until: premium ? until : null, lapsed: !premium && !!until };
}
