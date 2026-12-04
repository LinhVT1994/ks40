import 'server-only';

import { randomInt } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db';
import { createNotificationAction } from '@/lib/notifications';
import { formatVnd, generatePaymentCode, parsePaymentAccount, type PaymentAccount } from '@/features/consultations/lib/payment';
import { platformFee } from '@/features/consultations/lib/packages';
import { getFeePercent, getPaymentAccount } from '@/features/consultations/server/core';
import { DONATION_HOLD_HOURS, DONATION_MESSAGE_MAX, MAX_OPEN_DONATIONS, checkDonationAmount } from '../lib/donation';

/*
 * Donations from readers to authors. The reader transfers to the system account with an "LD…" code;
 * an admin matches it against the bank statement, then the author's share counts as earnings and is
 * paid out monthly with consultations and shop sales.
 */

export type Result<T = object> = ({ success: true } & T) | { success: false; error: string };

export type DonationPayment = { code: string; amount: number; account: PaymentAccount; holdUntil: string | null; reported: boolean };

const STALE_REASON = 'Quá hạn chuyển khoản';

/** Drop donations nobody reported a transfer for in time. Cheap enough to run on every read. */
export async function releaseStaleDonations() {
  await db.donation.updateMany({
    where: { status: 'AWAITING_PAYMENT', paymentReportedAt: null, createdAt: { lt: new Date(Date.now() - DONATION_HOLD_HOURS * 3600_000) } },
    data: { status: 'CANCELLED', cancelReason: STALE_REASON },
  });
}

const holdUntil = (createdAt: Date) => new Date(createdAt.getTime() + DONATION_HOLD_HOURS * 3600_000).toISOString();

/**
 * Whether readers can support this person: an active creator (writer, host or seller) with a bank
 * account to be paid into. Without the account the money would have nowhere to go.
 */
export async function acceptsDonations(userId: string): Promise<boolean> {
  return (await donationSetup(userId)) === 'ready';
}

/**
 * ready: readers can support them · needs-account: a creator who only lacks the bank account ·
 * none: not a creator (or not active), so donations don't apply.
 */
export async function donationSetup(userId: string): Promise<'ready' | 'needs-account' | 'none'> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { status: true, canWrite: true, canConsult: true, canSell: true, role: true, consultationSettings: { select: { payoutAccount: true } } },
  });
  if (!user || user.status !== 'ACTIVE') return 'none';
  if (!user.canWrite && !user.canConsult && !user.canSell && user.role !== 'ADMIN') return 'none';
  return parsePaymentAccount(user.consultationSettings?.payoutAccount).ok ? 'ready' : 'needs-account';
}

const refresh = () => { revalidatePath('/admin/payments'); revalidatePath('/earnings'); };

export async function createDonation(donorId: string, input: { recipientId: string; articleId?: string | null; amount: number; message?: string; anonymous?: boolean }): Promise<Result<{ id: string; payment: DonationPayment }>> {
  if (input.recipientId === donorId) return { success: false, error: 'Bạn không thể tự ủng hộ chính mình' };
  const checked = checkDonationAmount(input.amount);
  if (!checked.ok) return { success: false, error: checked.error };
  if (!(await acceptsDonations(input.recipientId))) return { success: false, error: 'Tác giả này chưa nhận ủng hộ' };
  const account = await getPaymentAccount();
  if (!account) return { success: false, error: 'Hệ thống tạm thời chưa nhận chuyển khoản. Hãy thử lại sau.' };

  await releaseStaleDonations();
  const open = await db.donation.count({ where: { donorId, status: 'AWAITING_PAYMENT', paymentReportedAt: null } });
  if (open >= MAX_OPEN_DONATIONS) return { success: false, error: `Bạn đang có ${open} khoản ủng hộ chờ chuyển khoản. Hãy chuyển hoặc hủy bớt trước.` };

  // Only keep the article when it really is the recipient's, so the author sees where it came from.
  const articleId = input.articleId
    ? (await db.article.findFirst({ where: { id: input.articleId, authorId: input.recipientId }, select: { id: true } }))?.id ?? null
    : null;
  const message = (input.message ?? '').trim().slice(0, DONATION_MESSAGE_MAX) || null;
  const fee = platformFee(checked.amount, await getFeePercent());

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const d = await db.donation.create({
        data: {
          donorId, recipientId: input.recipientId, articleId, amount: checked.amount, platformFee: fee, message,
          anonymous: !!input.anonymous, paymentCode: generatePaymentCode(randomInt, 'LD'),
        },
        select: { id: true, paymentCode: true, createdAt: true },
      });
      return { success: true, id: d.id, payment: { code: d.paymentCode, amount: checked.amount, account, reported: false, holdUntil: holdUntil(d.createdAt) } };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') continue;
      throw err;
    }
  }
  return { success: false, error: 'Không tạo được khoản ủng hộ, hãy thử lại' };
}

/** The reader's donation to this author still waiting for their transfer, to pick it up again. */
export async function pendingDonation(donorId: string, recipientId: string): Promise<{ id: string; payment: DonationPayment } | null> {
  await releaseStaleDonations();
  const d = await db.donation.findFirst({
    where: { donorId, recipientId, status: 'AWAITING_PAYMENT' },
    orderBy: { createdAt: 'desc' },
    select: { id: true, amount: true, paymentCode: true, paymentReportedAt: true, createdAt: true },
  });
  if (!d) return null;
  const account = await getPaymentAccount();
  if (!account) return null;
  return { id: d.id, payment: { code: d.paymentCode, amount: d.amount, account, reported: !!d.paymentReportedAt, holdUntil: d.paymentReportedAt ? null : holdUntil(d.createdAt) } };
}

/** The reader says they've transferred: it no longer expires and admins are asked to check. */
export async function reportDonation(donorId: string, id: string): Promise<Result<{ late: boolean }>> {
  const d = await db.donation.findUnique({ where: { id }, select: { donorId: true, status: true, paymentCode: true, paymentReportedAt: true, amount: true } });
  if (!d || d.donorId !== donorId) return { success: false, error: 'Không tìm thấy khoản ủng hộ' };
  if (d.paymentReportedAt) return { success: true, late: false };
  if (d.status !== 'AWAITING_PAYMENT' && d.status !== 'CANCELLED') return { success: false, error: 'Khoản ủng hộ này không còn chờ chuyển khoản' };
  await db.donation.updateMany({ where: { id, paymentReportedAt: null }, data: { paymentReportedAt: new Date() } });
  const admins = await db.user.findMany({ where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true } });
  for (const a of admins) void createNotificationAction(a.id, 'SYSTEM', 'Có khoản ủng hộ báo đã chuyển khoản', { message: `${d.paymentCode} · ${formatVnd(d.amount)}`, link: '/admin/payments?queue=donations' });
  refresh();
  return { success: true, late: d.status === 'CANCELLED' };
}

/** Only a donation not yet reported as transferred can be cancelled. */
export async function cancelDonation(donorId: string, id: string): Promise<Result> {
  const updated = await db.donation.updateMany({
    where: { id, donorId, status: 'AWAITING_PAYMENT', paymentReportedAt: null },
    data: { status: 'CANCELLED', cancelReason: 'Bạn đã hủy' },
  });
  if (updated.count === 0) return { success: false, error: 'Khoản ủng hộ này không hủy được' };
  return { success: true };
}
