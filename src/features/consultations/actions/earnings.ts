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
import { getFeePercent, getPayoutSchedule } from '../server/core';
import { PAYOUT_CONFIG_KEY, closedPeriod, monthLabel, parsePayoutSchedule, payoutDateLabel, payoutPlan, periodDue, type PayoutPlan, type PayoutSchedule } from '../lib/payouts';

type Result = { success: true } | { success: false; error: string };

const PAYOUT_NOTE_MAX = 200;

/** Paid bookings, the only ones that matter for earnings. */
const paidWhere: Prisma.ConsultationWhereInput = { price: { gt: 0 }, paidAt: { not: null } };
const earningFields = { price: true, platformFee: true, status: true, endAt: true, paidAt: true, refundedAt: true, payoutId: true } as const;

/**
 * Paid shop sales as earning rows: earned as soon as the order is paid (nothing has to "take place"),
 * a refunded order counts as a refund.
 */
async function shopRows(where: Prisma.OrderItemWhereInput, client: Pick<typeof db, 'orderItem'> = db) {
  const items = await client.orderItem.findMany({
    where: { ...where, price: { gt: 0 }, order: { status: { in: ['PAID', 'REFUNDED'] }, paidAt: { not: null } } },
    select: { id: true, sellerId: true, title: true, price: true, platformFee: true, payoutId: true, order: { select: { status: true, paidAt: true, refundedAt: true, buyer: { select: { name: true } } } } },
  });
  return items.map(i => ({
    id: i.id, hostId: i.sellerId, kind: 'shop' as const, title: i.title, counterpart: i.order.buyer.name,
    price: i.price, platformFee: i.platformFee, status: i.order.status === 'PAID' ? 'CONFIRMED' : 'CANCELLED',
    startAt: i.order.paidAt!, endAt: i.order.paidAt!, paidAt: i.order.paidAt, refundedAt: i.order.refundedAt, payoutId: i.payoutId,
  }));
}

/** Confirmed donations from readers as earning rows: earned once an admin matched the transfer. */
async function donationRows(where: Prisma.DonationWhereInput, client: Pick<typeof db, 'donation'> = db) {
  const items = await client.donation.findMany({
    where: { ...where, status: { in: ['PAID', 'REFUNDED'] }, paidAt: { not: null } },
    select: { id: true, recipientId: true, amount: true, platformFee: true, status: true, paidAt: true, refundedAt: true, payoutId: true, anonymous: true, donor: { select: { name: true } }, article: { select: { title: true } } },
  });
  return items.map(d => ({
    id: d.id, hostId: d.recipientId, kind: 'donation' as const, title: d.article?.title ?? null, counterpart: d.anonymous ? 'Ẩn danh' : d.donor.name,
    price: d.amount, platformFee: d.platformFee, status: d.status === 'PAID' ? 'CONFIRMED' : 'CANCELLED',
    startAt: d.paidAt!, endAt: d.paidAt!, paidAt: d.paidAt, refundedAt: d.refundedAt, payoutId: d.payoutId,
  }));
}

/** Every paid session, shop sale and donation (of one host, or all), newest first, in one shape. */
async function earningRows(hostId?: string, client: Pick<typeof db, 'orderItem' | 'consultation' | 'donation'> = db) {
  const [sessions, sales, donations] = await Promise.all([
    client.consultation.findMany({
      where: { ...(hostId && { hostId }), ...paidWhere },
      select: { id: true, hostId: true, startAt: true, packageName: true, guest: { select: { name: true } }, ...earningFields },
    }),
    shopRows(hostId ? { sellerId: hostId } : {}, client),
    donationRows(hostId ? { recipientId: hostId } : {}, client),
  ]);
  return [
    ...sessions.map(({ guest, packageName, ...r }) => ({ ...r, kind: 'consultation' as const, title: packageName, counterpart: guest.name })),
    ...sales,
    ...donations,
  ].sort((a, b) => b.startAt.getTime() - a.startAt.getTime());
}

type Row = Awaited<ReturnType<typeof earningRows>>[number];

/** A session or sale inside a monthly payout, as admins and creators see it. */
export type PayoutItem = { id: string; kind: EarningKind; date: string; title: string | null; counterpart: string; net: number };
const toItem = (r: Row): PayoutItem => ({ id: r.id, kind: r.kind, date: r.endAt.toISOString(), title: r.title, counterpart: r.counterpart, net: hostShare(r) });

const readAccount = (raw: Prisma.JsonValue | null | undefined): PaymentAccount | null => {
  if (!raw) return null;
  const parsed = parsePaymentAccount(raw);
  return parsed.ok ? parsed.account : null;
};

/** Where money came from: a consultation, a product sold in the shop, or a reader's donation. */
export type EarningKind = 'consultation' | 'shop' | 'donation';

/* ── Host ──────────────────────────────────────────────────── */

export type EarningSession = {
  id: string;
  kind: EarningKind;
  startAt: string;
  guestName: string;
  packageName: string | null;
  price: number;
  fee: number;
  net: number;
  state: EarningState;
  refunded: boolean;
  /** Already paid out to the creator (part of a monthly payout). */
  settled: boolean;
};

export type MyEarnings = {
  summary: EarningsSummary;
  months: MonthEarnings[];
  sessions: EarningSession[];
  payouts: { id: string; amount: number; note: string | null; paidAt: string; period: string | null }[];
  payoutAccount: PaymentAccount | null;
  feePercent: number;
  /** Next monthly payout and what this month has earned so far. */
  plan: PayoutPlan;
};

export async function getMyEarningsAction(): Promise<MyEarnings | null> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;
  const [rows, payouts, settings, feePercent, schedule] = await Promise.all([
    earningRows(userId),
    db.consultationPayout.findMany({ where: { hostId: userId }, orderBy: { paidAt: 'desc' }, select: { id: true, amount: true, note: true, paidAt: true, period: true } }),
    db.consultationSettings.findUnique({ where: { userId }, select: { timezone: true, payoutAccount: true } }),
    getFeePercent(),
    getPayoutSchedule(),
  ]);
  const now = new Date();
  return {
    summary: summarizeEarnings(rows, payouts, now),
    months: monthlyEarnings(rows, now, settings?.timezone ?? DEFAULT_TIMEZONE),
    sessions: rows.slice(0, 100).map(r => ({
      id: r.id, kind: r.kind, startAt: r.startAt.toISOString(), guestName: r.counterpart, packageName: r.title,
      price: r.price, fee: r.platformFee, net: hostShare(r), state: earningState(r, now), refunded: !!r.refundedAt, settled: !!r.payoutId,
    })),
    payouts: payouts.map(p => ({ id: p.id, amount: p.amount, note: p.note, paidAt: p.paidAt.toISOString(), period: p.period })),
    payoutAccount: readAccount(settings?.payoutAccount),
    feePercent,
    plan: payoutPlan(rows, payouts, now, schedule),
  };
}

/** Where admins send this host's earnings. `null` removes it. */
export async function savePayoutAccountAction(input: PaymentAccount | null): Promise<Result & { account?: PaymentAccount | null }> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { success: false, error: 'Bạn cần đăng nhập' };
  const user = await db.user.findUnique({ where: { id: userId }, select: { canConsult: true, canSell: true, canWrite: true } });
  // Writers too: an account to be paid into is what lets readers support them.
  if (!user?.canConsult && !user?.canSell && !user?.canWrite) return { success: false, error: 'Tài khoản của bạn chưa được admin cấp quyền viết bài, tư vấn hay bán sản phẩm' };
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

/** One creator in a monthly payout run. */
export type MonthlyPayoutRow = {
  hostId: string;
  name: string;
  email: string | null;
  payoutAccount: PaymentAccount | null;
  /** To transfer now; for a paid row, what was paid. */
  amount: number;
  /** Sessions and sales this payout covers (for a paid row, the ones it settled). */
  items: PayoutItem[];
  itemsTotal: number;
  earnedInMonth: number;
  /** Paid earlier outside the monthly run, taken off this amount. */
  credit: number;
  paid: boolean;
  paidAt: string | null;
  /** Under the minimum: rolls into next month. */
  belowMinimum: boolean;
};

export type MonthlyPayouts = { period: string; date: string; schedule: PayoutSchedule; rows: MonthlyPayoutRow[] };

export type AdminEarnings = {
  feePercent: number;
  monthly: MonthlyPayouts;
  /** All hosts together; `fees` is the platform's revenue. */
  totals: EarningsSummary & { refundsDue: number; refunded: number };
  months: MonthEarnings[];
  hosts: HostEarningsRow[];
  payouts: { id: string; hostName: string; amount: number; note: string | null; paidAt: string }[];
};

export async function getAdminEarningsAction(): Promise<AdminEarnings> {
  await requireAdmin();
  const [rows, payouts, feePercent, schedule] = await Promise.all([
    earningRows(),
    db.consultationPayout.findMany({ orderBy: { paidAt: 'desc' }, select: { id: true, hostId: true, amount: true, note: true, paidAt: true, period: true, host: { select: { name: true } } } }),
    getFeePercent(),
    getPayoutSchedule(),
  ]);
  const now = new Date();
  const hostIds = [...new Set([...rows.map(r => r.hostId), ...payouts.map(p => p.hostId)])];
  const hosts = await db.user.findMany({
    where: { id: { in: hostIds } },
    select: { id: true, name: true, username: true, email: true, consultationSettings: { select: { payoutAccount: true } } },
  });

  const refunds = rows.filter(r => earningState(r, now) === 'refund');
  const period = closedPeriod(now);
  const monthlyRows: MonthlyPayoutRow[] = hosts.map(h => {
    const own = payouts.filter(p => p.hostId === h.id);
    const due = periodDue(rows.filter(r => r.hostId === h.id), own, period, now);
    const paid = own.find(p => p.period === period);
    const settled = paid ? rows.filter(r => r.payoutId === paid.id) : [];
    return {
      hostId: h.id, name: h.name, email: h.email, payoutAccount: readAccount(h.consultationSettings?.payoutAccount),
      amount: paid ? paid.amount : due.amount,
      items: (paid ? settled : due.items).map(toItem),
      itemsTotal: paid ? settled.reduce((n, r) => n + hostShare(r), 0) : due.itemsTotal,
      earnedInMonth: due.earnedInMonth, credit: paid ? 0 : due.credit,
      paid: !!paid, paidAt: paid?.paidAt.toISOString() ?? null,
      belowMinimum: !paid && due.amount < schedule.minimum,
    };
  })
    .filter(r => r.paid || r.items.length > 0)
    // To pay first (largest first), then the ones rolling over, then the ones done.
    .sort((a, b) => Number(a.paid) - Number(b.paid) || Number(a.belowMinimum) - Number(b.belowMinimum) || b.amount - a.amount);
  return {
    feePercent,
    monthly: { period, date: payoutDateLabel(period, schedule.day), schedule, rows: monthlyRows },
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
    const [sessions, sales, donations, paid] = await Promise.all([
      tx.consultation.findMany({ where: { hostId: host.id, ...paidWhere }, select: earningFields }),
      shopRows({ sellerId: host.id }, tx),
      donationRows({ recipientId: host.id }, tx),
      tx.consultationPayout.findMany({ where: { hostId: host.id }, select: { amount: true } }),
    ]);
    const { balance } = summarizeEarnings([...sessions, ...sales, ...donations], paid, new Date());
    if (amount > balance) return false;
    await tx.consultationPayout.create({ data: { hostId: host.id, amount, note, createdById: admin.id } });
    return true;
  });
  if (!ok) return { success: false, error: 'Số tiền lớn hơn số còn phải trả cho tác giả' };

  void createNotificationAction(host.id, 'SYSTEM', `Bạn đã nhận ${formatVnd(amount)} thu nhập tư vấn`, { message: note ?? 'Đã chuyển vào tài khoản nhận tiền của bạn', link: '/earnings' });
  if (host.email) void sendConsultationEmail({
    to: host.email, subject: `Đã chuyển ${formatVnd(amount)} thu nhập tư vấn`, heading: 'Đã chuyển thu nhập tư vấn',
    lines: [`Chúng tôi đã chuyển **${formatVnd(amount)}** vào tài khoản nhận tiền của bạn.`, ...(note ? [`Ghi chú: ${note}`] : [])],
    ctaUrl: `${SITE_URL}/earnings`, ctaLabel: 'Xem thu nhập',
  });
  revalidatePath('/admin/payments');
  revalidatePath('/consultations');
  return { success: true };
}

/** Admin: change the payout day (1–28) and the minimum amount. */
export async function savePayoutScheduleAction(input: PayoutSchedule): Promise<Result> {
  await requireAdmin();
  const value = parsePayoutSchedule(input);
  if (!value) return { success: false, error: 'Ngày trả phải từ 1 đến 28, mức tối thiểu từ 0 đến 10.000.000đ' };
  await db.siteConfig.upsert({ where: { key: PAYOUT_CONFIG_KEY }, update: { value }, create: { key: PAYOUT_CONFIG_KEY, value } });
  revalidatePath('/admin/payments');
  return { success: true };
}

const fmtDate = (d: Date) => d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });
const EMAIL_ITEMS = 8;

type PayOutcome = { ok: true; amount: number; items: number } | { ok: false; error: string };

/**
 * Pays one creator's monthly payout: every earned, still unpaid session and sale through `period`. It
 * records the payout and marks each of those items as paid by it, in one transaction, then emails a
 * statement. The amount is always computed here, never taken from the client.
 */
async function settleMonthly(hostId: string, period: string, adminId: string | null, now: Date): Promise<PayOutcome> {
  const host = await db.user.findUnique({
    where: { id: hostId },
    select: { id: true, name: true, email: true, consultationSettings: { select: { payoutAccount: true } } },
  });
  if (!host) return { ok: false, error: 'Không tìm thấy tác giả' };
  const account = readAccount(host.consultationSettings?.payoutAccount);
  if (!account) return { ok: false, error: `${host.name} chưa có tài khoản nhận tiền` };

  const result = await db.$transaction(async tx => {
    // One payout per host at a time, so two admins can't both pay the same items.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`payout:${host.id}`}))`;
    const [rows, paid] = await Promise.all([
      earningRows(host.id, tx),
      tx.consultationPayout.findMany({ where: { hostId: host.id }, select: { amount: true, period: true } }),
    ]);
    const due = periodDue(rows, paid, period, now);
    if (due.paid) return { ok: false as const, error: `Đã trả kỳ tháng ${monthLabel(period)} cho ${host.name}` };
    if (due.items.length === 0) return { ok: false as const, error: `${host.name} không còn khoản nào phải trả cho kỳ này` };
    const payout = await tx.consultationPayout.create({
      data: { hostId: host.id, amount: due.amount, period, note: `Thu nhập tháng ${monthLabel(period)}`, createdById: adminId },
    });
    const ids = (kind: Row['kind']) => due.items.filter(r => r.kind === kind).map(r => r.id);
    await tx.consultation.updateMany({ where: { id: { in: ids('consultation') }, payoutId: null }, data: { payoutId: payout.id } });
    await tx.orderItem.updateMany({ where: { id: { in: ids('shop') }, payoutId: null }, data: { payoutId: payout.id } });
    await tx.donation.updateMany({ where: { id: { in: ids('donation') }, payoutId: null }, data: { payoutId: payout.id } });
    return { ok: true as const, due };
  });
  if (!result.ok) return result;

  const { due } = result;
  const label = monthLabel(period);
  const list = [...due.items].sort((a, b) => a.endAt.getTime() - b.endAt.getTime());
  void createNotificationAction(host.id, 'SYSTEM', `Đã chuyển ${formatVnd(due.amount)} thu nhập tháng ${label}`, { message: `${due.items.length} khoản thu nhập đã được thanh toán`, link: '/earnings' });
  if (host.email) void sendConsultationEmail({
    to: host.email,
    subject: `Thu nhập tháng ${label}: đã chuyển ${formatVnd(due.amount)}`,
    heading: `Thu nhập tháng ${label} đã được chuyển`,
    lines: [
      `Chúng tôi đã chuyển **${formatVnd(due.amount)}** vào tài khoản nhận tiền của bạn (số tài khoản kết thúc bằng **${account.accountNumber.slice(-4)}**).`,
      `Khoản này thanh toán **${due.items.length}** khoản (tư vấn, sản phẩm, ủng hộ), tổng **${formatVnd(due.itemsTotal)}** sau phí nền tảng:`,
      ...list.slice(0, EMAIL_ITEMS).map(r => `${fmtDate(r.endAt)} · ${r.kind === 'shop' ? r.title ?? 'Sản phẩm' : r.kind === 'donation' ? 'Ủng hộ' : 'Tư vấn'} · ${r.counterpart}: **${formatVnd(hostShare(r))}**`),
      ...(list.length > EMAIL_ITEMS ? [`và ${list.length - EMAIL_ITEMS} khoản khác, xem đủ trong trang Thu nhập.`] : []),
      ...(due.credit > 0 ? [`Đã trừ **${formatVnd(Math.min(due.credit, due.itemsTotal))}** bạn nhận trước đó.`] : []),
    ],
    ctaUrl: `${SITE_URL}/earnings`, ctaLabel: 'Xem chi tiết thu nhập',
    footer: 'Bạn nhận email này vì có thu nhập từ tư vấn hoặc bán sản phẩm trên Lenote.dev.',
  });
  return { ok: true, amount: due.amount, items: due.items.length };
}

/** Admin: record last month's payout to one creator, after transferring it. */
export async function payMonthlyAction(input: { hostId: string; period: string }): Promise<Result & { amount?: number }> {
  const admin = await requireAdmin();
  const now = new Date();
  const period = closedPeriod(now);
  if (input.period !== period) return { success: false, error: `Chỉ trả được kỳ tháng ${monthLabel(period)}. Hãy tải lại trang.` };
  const out = await settleMonthly(input.hostId, period, admin.id ?? null, now);
  if (!out.ok) return { success: false, error: out.error };
  revalidatePath('/admin/payments');
  revalidatePath('/earnings');
  return { success: true, amount: out.amount };
}

/**
 * Admin: after a bulk transfer (e.g. from the CSV), mark the given creators paid for last month in one
 * go. Each is settled on its own, so one failure doesn't stop the rest.
 */
export async function payAllMonthlyAction(input: { hostIds: string[]; period: string }): Promise<{ success: boolean; paid: number; amount: number; errors: string[] }> {
  const admin = await requireAdmin();
  const now = new Date();
  const period = closedPeriod(now);
  if (input.period !== period) return { success: false, paid: 0, amount: 0, errors: [`Chỉ trả được kỳ tháng ${monthLabel(period)}. Hãy tải lại trang.`] };
  let paid = 0, amount = 0;
  const errors: string[] = [];
  for (const hostId of [...new Set(input.hostIds)].slice(0, 500)) {
    const out = await settleMonthly(hostId, period, admin.id ?? null, now);
    if (out.ok) { paid++; amount += out.amount; } else errors.push(out.error);
  }
  revalidatePath('/admin/payments');
  revalidatePath('/earnings');
  return { success: errors.length === 0, paid, amount, errors };
}
