'use server';

import type { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { requireAdmin } from '@/lib/authorization';
import { createNotificationAction } from '@/lib/notifications';
import { formatVnd } from '@/features/consultations/lib/payment';
import { NOTES_PLANS, extendNotesPremium } from './plan';
import { refreshNotesPremium, releaseStaleNotesOrders } from './server';

type Result = { success: true } | { success: false; error: string };

export type NotesOrderQueue = 'awaiting' | 'all';

export type AdminNotesOrderRow = {
  id: string; code: string; plan: 'MONTH' | 'YEAR'; amount: number; status: string; createdAt: string;
  reportedAt: string | null; paidAt: string | null; note: string | null;
  user: { name: string; email: string | null; premiumUntil: string | null };
};

/** Includes orders that expired before a late "I've transferred", which still need matching. */
const awaiting: Prisma.NotesPlanOrderWhereInput = { OR: [{ status: 'AWAITING_PAYMENT' }, { status: 'CANCELLED', paymentReportedAt: { not: null }, paidAt: null }] };

export async function getAdminNotesOrdersAction({ queue, q }: { queue: NotesOrderQueue; q?: string }) {
  await requireAdmin();
  await releaseStaleNotesOrders();
  const search = q?.trim();
  const where: Prisma.NotesPlanOrderWhereInput = {
    ...(queue === 'awaiting' && awaiting),
    ...(search && {
      AND: [{ OR: [
        { paymentCode: { contains: search.toUpperCase() } },
        { user: { name: { contains: search, mode: 'insensitive' } } },
        { user: { email: { contains: search, mode: 'insensitive' } } },
      ] }],
    }),
  };
  const [rows, awaitingCount] = await Promise.all([
    db.notesPlanOrder.findMany({
      where,
      orderBy: queue === 'awaiting' ? [{ paymentReportedAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }] : { createdAt: 'desc' },
      take: 100,
      include: { user: { select: { name: true, email: true, notesPremiumUntil: true } } },
    }),
    db.notesPlanOrder.count({ where: awaiting }),
  ]);
  return {
    awaitingCount,
    rows: rows.map((o): AdminNotesOrderRow => ({
      id: o.id, code: o.paymentCode, plan: o.plan, amount: o.amount, status: o.status, createdAt: o.createdAt.toISOString(),
      reportedAt: o.paymentReportedAt?.toISOString() ?? null, paidAt: o.paidAt?.toISOString() ?? null, note: o.cancelReason,
      user: { name: o.user.name, email: o.user.email, premiumUntil: o.user.notesPremiumUntil?.toISOString() ?? null },
    })),
  };
}

const vnDate = (d: Date) => d.toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' });

/** The transfer arrived: the member's Premium runs on by the plan's days (from its end if still ahead, else from now). */
export async function confirmNotesOrderAction(id: string): Promise<Result> {
  const admin = await requireAdmin();
  // One transaction: the order is claimed and the time added together, so two clicks can't add it twice.
  const done = await db.$transaction(async tx => {
    const o = await tx.notesPlanOrder.findUnique({ where: { id }, select: { userId: true, plan: true, amount: true, paymentCode: true } });
    if (!o) return { error: 'Không tìm thấy đơn' } as const;
    const claimed = await tx.notesPlanOrder.updateMany({
      where: { id, paidAt: null, status: { in: ['AWAITING_PAYMENT', 'CANCELLED'] } },
      data: { status: 'PAID', paidAt: new Date(), paymentConfirmedById: admin.id, cancelReason: null },
    });
    if (claimed.count === 0) return { error: 'Đơn đã được xử lý' } as const;
    // Two of the member's orders confirmed at once each add their days: the second waits for the first's end.
    await tx.$queryRaw`SELECT 1 FROM "User" WHERE id = ${o.userId} FOR UPDATE`;
    const user = await tx.user.findUnique({ where: { id: o.userId }, select: { notesPremiumUntil: true } });
    const until = extendNotesPremium(user?.notesPremiumUntil, o.plan);
    await tx.user.update({ where: { id: o.userId }, data: { notesPremiumUntil: until } });
    return { order: o, until } as const;
  });
  if ('error' in done) return { success: false, error: done.error! };

  const { order, until } = done;
  void createNotificationAction(order.userId, 'SYSTEM', 'Sổ note Premium đã được kích hoạt', {
    message: `${order.paymentCode} · gói ${NOTES_PLANS[order.plan].name} ${formatVnd(order.amount)} · dùng tới ${vnDate(until)}`,
    link: '/notes/premium',
  });
  refreshNotesPremium();
  return { success: true };
}

/** No matching transfer: cancel it and tell the member. */
export async function rejectNotesOrderAction(id: string, reason?: string): Promise<Result> {
  await requireAdmin();
  const note = (reason ?? '').trim().slice(0, 300) || 'Không tìm thấy giao dịch chuyển khoản';
  const o = await db.notesPlanOrder.findUnique({ where: { id }, select: { userId: true, paymentCode: true } });
  if (!o) return { success: false, error: 'Không tìm thấy đơn' };
  const updated = await db.notesPlanOrder.updateMany({ where: { id, paidAt: null, status: { in: ['AWAITING_PAYMENT', 'CANCELLED'] } }, data: { status: 'CANCELLED', cancelReason: note } });
  if (updated.count === 0) return { success: false, error: 'Đơn đã được xử lý' };
  void createNotificationAction(o.userId, 'SYSTEM', 'Chưa nhận được khoản thanh toán Sổ note Premium', { message: `${o.paymentCode} · ${note}`, link: '/notes/premium' });
  refreshNotesPremium();
  return { success: true };
}
