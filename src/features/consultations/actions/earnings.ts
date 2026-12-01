'use server';

import { auth } from '@/auth';
import { db } from '@/lib/db';
import { requireAdmin } from '@/lib/authorization';
import { revalidatePath } from 'next/cache';
import { Prisma } from '@prisma/client';
import { createNotificationAction } from '@/lib/notifications';
import { sendConsultationEmail } from '@/lib/email';
import { SITE_URL } from '@/lib/seo';
import { formatVnd, parsePaymentAccount, type PaymentAccount } from '../lib/payment';
import { earningState, hostShare, monthlyEarnings, summarizeEarnings, type EarningState, type EarningsSummary, type MonthEarnings } from '../lib/earnings';
import { DEFAULT_TIMEZONE } from '../lib/when';
import { getFeePercent } from '../server/core';

type Result = { success: true } | { success: false; error: string };

const PAYOUT_NOTE_MAX = 200;

/** Paid bookings, the only ones that matter for earnings. */
const paidWhere: Prisma.ConsultationWhereInput = { price: { gt: 0 }, paidAt: { not: null } };
const earningFields = { price: true, platformFee: true, status: true, endAt: true, paidAt: true, refundedAt: true } as const;

/**
 * Paid shop sales as earning rows: earned as soon as the order is paid (nothing has to "take place"),
 * a refunded order counts as a refund.
 */
async function shopRows(where: Prisma.OrderItemWhereInput, client: Pick<typeof db, 'orderItem'> = db) {
  const items = await client.orderItem.findMany({
    where: { ...where, price: { gt: 0 }, order: { status: { in: ['PAID', 'REFUNDED'] }, paidAt: { not: null } } },
    select: { id: true, sellerId: true, title: true, price: true, platformFee: true, order: { select: { status: true, paidAt: true, refundedAt: true, buyer: { select: { name: true } } } } },
  });
  return items.map(i => ({
    id: i.id, hostId: i.sellerId, kind: 'shop' as const, title: i.title, counterpart: i.order.buyer.name,
    price: i.price, platformFee: i.platformFee, status: i.order.status === 'PAID' ? 'CONFIRMED' : 'CANCELLED',
    startAt: i.order.paidAt!, endAt: i.order.paidAt!, paidAt: i.order.paidAt, refundedAt: i.order.refundedAt,
  }));
}

const readAccount = (raw: Prisma.JsonValue | null | undefined): PaymentAccount | null => {
  if (!raw) return null;
  const parsed = parsePaymentAccount(raw);
  return parsed.ok ? parsed.account : null;
};

/* ── Host ──────────────────────────────────────────────────── */

export type EarningSession = {
  id: string;
  /** A consultation, or a product sold in the shop. */
  kind: 'consultation' | 'shop';
  startAt: string;
  guestName: string;
  packageName: string | null;
  price: number;
  fee: number;
  net: number;
  state: EarningState;
  refunded: boolean;
};

export type MyEarnings = {
  summary: EarningsSummary;
  months: MonthEarnings[];
  sessions: EarningSession[];
  payouts: { id: string; amount: number; note: string | null; paidAt: string }[];
  payoutAccount: PaymentAccount | null;
  feePercent: number;
};

export async function getMyEarningsAction(): Promise<MyEarnings | null> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;
  const [sessions, sales, payouts, settings, feePercent] = await Promise.all([
    db.consultation.findMany({
      where: { hostId: userId, ...paidWhere },
      select: { id: true, startAt: true, packageName: true, guest: { select: { name: true } }, ...earningFields },
    }),
    shopRows({ sellerId: userId }),
    db.consultationPayout.findMany({ where: { hostId: userId }, orderBy: { paidAt: 'desc' }, select: { id: true, amount: true, note: true, paidAt: true } }),
    db.consultationSettings.findUnique({ where: { userId }, select: { timezone: true, payoutAccount: true } }),
    getFeePercent(),
  ]);
  const now = new Date();
  const rows = [
    ...sessions.map(r => ({ ...r, kind: 'consultation' as const, title: r.packageName, counterpart: r.guest.name })),
    ...sales,
  ].sort((a, b) => b.startAt.getTime() - a.startAt.getTime());
  return {
    summary: summarizeEarnings(rows, payouts, now),
    months: monthlyEarnings(rows, now, settings?.timezone ?? DEFAULT_TIMEZONE),
    sessions: rows.slice(0, 100).map(r => ({
      id: r.id, kind: r.kind, startAt: r.startAt.toISOString(), guestName: r.counterpart, packageName: r.title,
      price: r.price, fee: r.platformFee, net: hostShare(r), state: earningState(r, now), refunded: !!r.refundedAt,
    })),
    payouts: payouts.map(p => ({ id: p.id, amount: p.amount, note: p.note, paidAt: p.paidAt.toISOString() })),
    payoutAccount: readAccount(settings?.payoutAccount),
    feePercent,
  };
}

/** Where admins send this host's earnings. `null` removes it. */
export async function savePayoutAccountAction(input: PaymentAccount | null): Promise<Result & { account?: PaymentAccount | null }> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { success: false, error: 'Bạn cần đăng nhập' };
  const user = await db.user.findUnique({ where: { id: userId }, select: { canConsult: true, canSell: true } });
  if (!user?.canConsult && !user?.canSell) return { success: false, error: 'Tài khoản của bạn chưa được admin cấp quyền nhận tư vấn hay bán sản phẩm' };
  let account: PaymentAccount | null = null;
  if (input) {
    const parsed = parsePaymentAccount(input);
    if (!parsed.ok) return { success: false, error: parsed.error };
    account = parsed.account;
  }
  const value = (account ?? null) as unknown as Prisma.InputJsonValue;
  await db.consultationSettings.upsert({
    where: { userId },
    update: { payoutAccount: account ? value : Prisma.DbNull },
    create: { userId, ...(account && { payoutAccount: value }) },
  });
  revalidatePath('/consultations');
  revalidatePath('/admin/payments');
  return { success: true, account };
}

/* ── Admin ─────────────────────────────────────────────────── */

export type HostEarningsRow = {
  id: string;
  name: string;
  username: string | null;
  email: string | null;
  payoutAccount: PaymentAccount | null;
  summary: EarningsSummary;
  lastPayoutAt: string | null;
};

export type AdminEarnings = {
  feePercent: number;
  /** All hosts together; `fees` is the platform's revenue. */
  totals: EarningsSummary & { refundsDue: number; refunded: number };
  months: MonthEarnings[];
  hosts: HostEarningsRow[];
  payouts: { id: string; hostName: string; amount: number; note: string | null; paidAt: string }[];
};

export async function getAdminEarningsAction(): Promise<AdminEarnings> {
  await requireAdmin();
  const [consultationRows, sales, payouts, feePercent] = await Promise.all([
    db.consultation.findMany({ where: paidWhere, select: { hostId: true, ...earningFields } }),
    shopRows({}),
    db.consultationPayout.findMany({ orderBy: { paidAt: 'desc' }, select: { id: true, hostId: true, amount: true, note: true, paidAt: true, host: { select: { name: true } } } }),
    getFeePercent(),
  ]);
  const now = new Date();
  const rows = [...consultationRows, ...sales];
  const hostIds = [...new Set([...rows.map(r => r.hostId), ...payouts.map(p => p.hostId)])];
  const hosts = await db.user.findMany({
    where: { id: { in: hostIds } },
    select: { id: true, name: true, username: true, email: true, consultationSettings: { select: { payoutAccount: true } } },
  });

  const refunds = rows.filter(r => earningState(r, now) === 'refund');
  return {
    feePercent,
    totals: {
      ...summarizeEarnings(rows, payouts, now),
      refundsDue: refunds.filter(r => !r.refundedAt).reduce((n, r) => n + r.price, 0),
      refunded: refunds.filter(r => r.refundedAt).reduce((n, r) => n + r.price, 0),
    },
    months: monthlyEarnings(rows, now, DEFAULT_TIMEZONE),
    hosts: hosts.map(h => {
      const own = payouts.filter(p => p.hostId === h.id);
      return {
        id: h.id, name: h.name, username: h.username, email: h.email,
        payoutAccount: readAccount(h.consultationSettings?.payoutAccount),
        summary: summarizeEarnings(rows.filter(r => r.hostId === h.id), own, now),
        lastPayoutAt: own[0]?.paidAt.toISOString() ?? null,
      };
    })
      // Hosts whose only paid bookings were refunded have nothing to show.
      .filter(h => h.summary.earned > 0 || h.summary.upcoming > 0 || h.summary.paidOut > 0)
      .sort((a, b) => b.summary.balance - a.summary.balance || b.summary.earned - a.summary.earned),
    payouts: payouts.slice(0, 50).map(p => ({ id: p.id, hostName: p.host.name, amount: p.amount, note: p.note, paidAt: p.paidAt.toISOString() })),
  };
}

/** Record money sent to a host (outside the system). Capped at what they're owed. */
export async function recordPayoutAction(input: { hostId: string; amount: number; note?: string }): Promise<Result> {
  const admin = await requireAdmin();
  const amount = Number(input.amount);
  if (!Number.isInteger(amount) || amount <= 0) return { success: false, error: 'Số tiền không hợp lệ' };
  const note = (input.note ?? '').trim().slice(0, PAYOUT_NOTE_MAX) || null;
  const host = await db.user.findUnique({ where: { id: input.hostId }, select: { id: true, name: true, email: true } });
  if (!host) return { success: false, error: 'Không tìm thấy tác giả' };

  const ok = await db.$transaction(async tx => {
    // One payout per host at a time, so two admins can't both pay out the same balance.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`payout:${host.id}`}))`;
    const [sessions, sales, paid] = await Promise.all([
      tx.consultation.findMany({ where: { hostId: host.id, ...paidWhere }, select: earningFields }),
      shopRows({ sellerId: host.id }, tx),
      tx.consultationPayout.findMany({ where: { hostId: host.id }, select: { amount: true } }),
    ]);
    const { balance } = summarizeEarnings([...sessions, ...sales], paid, new Date());
    if (amount > balance) return false;
    await tx.consultationPayout.create({ data: { hostId: host.id, amount, note, createdById: admin.id } });
    return true;
  });
  if (!ok) return { success: false, error: 'Số tiền lớn hơn số còn phải trả cho tác giả' };

  void createNotificationAction(host.id, 'SYSTEM', `Bạn đã nhận ${formatVnd(amount)} thu nhập tư vấn`, { message: note ?? 'Đã chuyển vào tài khoản nhận tiền của bạn', link: '/earnings' });
  if (host.email) void sendConsultationEmail({
    to: host.email, subject: `Đã chuyển ${formatVnd(amount)} thu nhập tư vấn`, heading: 'Đã chuyển thu nhập tư vấn',
    lines: [`Chúng tôi đã chuyển ${formatVnd(amount)} vào tài khoản nhận tiền của bạn.`, ...(note ? [`Ghi chú: ${note}`] : [])],
    ctaUrl: `${SITE_URL}/earnings`, ctaLabel: 'Xem thu nhập',
  });
  revalidatePath('/admin/payments');
  revalidatePath('/consultations');
  return { success: true };
}
