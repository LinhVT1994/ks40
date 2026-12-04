'use server';

import { db } from '@/lib/db';
import { requireAdmin } from '@/lib/authorization';
import { revalidatePath } from 'next/cache';
import type { Prisma } from '@prisma/client';
import { createNotificationAction } from '@/lib/notifications';
import { sendConsultationEmail } from '@/lib/email';
import { SITE_URL } from '@/lib/seo';
import { formatVnd } from '@/features/consultations/lib/payment';
import { releaseStaleDonations } from '../server/core';

type Result = { success: true } | { success: false; error: string };

const refresh = () => { revalidatePath('/admin/payments'); revalidatePath('/earnings'); };

export type DonationQueue = 'awaiting' | 'all';

export type AdminDonationRow = {
  id: string; code: string; amount: number; fee: number; status: string; createdAt: string;
  reportedAt: string | null; paidAt: string | null; refundedAt: string | null; note: string | null;
  message: string | null; anonymous: boolean; article: { title: string; slug: string } | null;
  donor: { name: string; email: string | null };
  recipient: { name: string };
};

/** Includes donations that expired before a late "I've transferred", which still need matching. */
const awaiting: Prisma.DonationWhereInput = { OR: [{ status: 'AWAITING_PAYMENT' }, { status: 'CANCELLED', paymentReportedAt: { not: null }, paidAt: null }] };

export async function getAdminDonationsAction({ queue, q }: { queue: DonationQueue; q?: string }) {
  await requireAdmin();
  await releaseStaleDonations();
  const search = q?.trim();
  const where: Prisma.DonationWhereInput = {
    ...(queue === 'awaiting' && awaiting),
    ...(search && {
      AND: [{ OR: [
        { paymentCode: { contains: search.toUpperCase() } },
        { donor: { name: { contains: search, mode: 'insensitive' } } },
        { donor: { email: { contains: search, mode: 'insensitive' } } },
        { recipient: { name: { contains: search, mode: 'insensitive' } } },
      ] }],
    }),
  };
  const [rows, awaitingCount] = await Promise.all([
    db.donation.findMany({
      where,
      orderBy: queue === 'awaiting' ? [{ paymentReportedAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }] : { createdAt: 'desc' },
      take: 100,
      include: { donor: { select: { name: true, email: true } }, recipient: { select: { name: true } }, article: { select: { title: true, slug: true } } },
    }),
    db.donation.count({ where: awaiting }),
  ]);
  return {
    awaitingCount,
    rows: rows.map((d): AdminDonationRow => ({
      id: d.id, code: d.paymentCode, amount: d.amount, fee: d.platformFee, status: d.status, createdAt: d.createdAt.toISOString(),
      reportedAt: d.paymentReportedAt?.toISOString() ?? null, paidAt: d.paidAt?.toISOString() ?? null, refundedAt: d.refundedAt?.toISOString() ?? null,
      note: d.cancelReason, message: d.message, anonymous: d.anonymous, article: d.article,
      donor: d.donor, recipient: d.recipient,
    })),
  };
}

async function load(id: string) {
  return db.donation.findUnique({
    where: { id },
    include: { donor: { select: { name: true, email: true } }, recipient: { select: { id: true, name: true, email: true } }, article: { select: { title: true, slug: true } } },
  });
}

/** The transfer arrived: thank the reader and tell the author, whose share now counts as earnings. */
export async function confirmDonationAction(id: string): Promise<Result> {
  const admin = await requireAdmin();
  const d = await load(id);
  if (!d) return { success: false, error: 'Không tìm thấy khoản ủng hộ' };
  const updated = await db.donation.updateMany({
    where: { id, paidAt: null, status: { in: ['AWAITING_PAYMENT', 'CANCELLED'] } },
    data: { status: 'PAID', paidAt: new Date(), paymentConfirmedById: admin.id, cancelReason: null },
  });
  if (updated.count === 0) return { success: false, error: 'Khoản ủng hộ đã được xử lý' };

  const from = d.anonymous ? 'Một bạn đọc' : d.donor.name;
  const where = d.article ? ` qua bài “${d.article.title}”` : '';
  const net = d.amount - d.platformFee;
  void createNotificationAction(d.recipient.id, 'SYSTEM', `${from} đã ủng hộ bạn ${formatVnd(d.amount)}`, {
    message: d.message ? `“${d.message}”` : `Bạn nhận ${formatVnd(net)} sau phí, chuyển cùng thu nhập hằng tháng.`,
    link: '/earnings',
  });
  if (d.recipient.email) void sendConsultationEmail({
    to: d.recipient.email, subject: `${from} đã ủng hộ bạn ${formatVnd(d.amount)}`, heading: 'Bạn vừa được ủng hộ',
    lines: [
      `**${from}** đã ủng hộ bạn **${formatVnd(d.amount)}**${where}.`,
      ...(d.message ? [`Lời nhắn: “${d.message}”`] : []),
      `Bạn nhận **${formatVnd(net)}** sau phí nền tảng. Khoản này được chuyển cùng thu nhập hằng tháng.`,
    ],
    ctaUrl: `${SITE_URL}/earnings`, ctaLabel: 'Xem thu nhập',
    footer: 'Bạn nhận email này vì bạn đọc đã ủng hộ bạn trên Lenote.dev.',
  });
  void createNotificationAction(d.donorId, 'SYSTEM', `Cảm ơn bạn đã ủng hộ ${d.recipient.name}`, {
    message: `${d.paymentCode} · ${formatVnd(d.amount)} đã tới tác giả`,
    ...(d.article && { link: `/article/${d.article.slug}` }),
  });
  refresh();
  return { success: true };
}

/** No matching transfer: cancel it and tell the reader. */
export async function rejectDonationAction(id: string, reason?: string): Promise<Result> {
  await requireAdmin();
  const note = (reason ?? '').trim().slice(0, 300) || 'Không tìm thấy giao dịch chuyển khoản';
  const d = await load(id);
  if (!d) return { success: false, error: 'Không tìm thấy khoản ủng hộ' };
  const updated = await db.donation.updateMany({ where: { id, paidAt: null, status: { in: ['AWAITING_PAYMENT', 'CANCELLED'] } }, data: { status: 'CANCELLED', cancelReason: note } });
  if (updated.count === 0) return { success: false, error: 'Khoản ủng hộ đã được xử lý' };
  void createNotificationAction(d.donorId, 'SYSTEM', 'Chưa nhận được khoản ủng hộ của bạn', { message: `${d.paymentCode} · ${note}` });
  refresh();
  return { success: true };
}

/** Money sent back to the reader (outside the system): the author loses it from their earnings. */
export async function refundDonationAction(id: string, reason?: string): Promise<Result> {
  await requireAdmin();
  const note = (reason ?? '').trim().slice(0, 300) || 'Đã hoàn tiền';
  const d = await load(id);
  if (!d) return { success: false, error: 'Không tìm thấy khoản ủng hộ' };
  // Once it's part of a payout the author already has the money, so it can't be taken back here.
  const updated = await db.donation.updateMany({ where: { id, status: 'PAID', payoutId: null }, data: { status: 'REFUNDED', refundedAt: new Date(), cancelReason: note } });
  if (updated.count === 0) return { success: false, error: 'Chỉ hoàn được khoản đã nhận và chưa trả cho tác giả' };
  void createNotificationAction(d.donorId, 'SYSTEM', `Đã hoàn ${formatVnd(d.amount)} cho khoản ủng hộ ${d.paymentCode}`, { message: note });
  refresh();
  return { success: true };
}
