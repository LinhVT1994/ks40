'use server';

import { auth } from '@/auth';
import { db } from '@/lib/db';
import { randomInt } from 'node:crypto';
import { Prisma, type ConsultationStatus } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { createNotificationAction } from '@/lib/notifications';
import { sendConsultationEmail } from '@/lib/email';
import { completedEmail } from '../lib/emails';
import { SITE_URL } from '@/lib/seo';
import {
  dateKeyInZone, findBookableSlot, generateSlotStates, minutesInZone, isValidTimeZone, parseDateOverrides, parseWeeklySlots, type DateOverrides, type WeeklySlot,
} from '../lib/slots';
import { canHideConsultation } from '../lib/hide';
import { PAYMENT_HOLD_MINUTES, generatePaymentCode, type PaymentAccount } from '../lib/payment';
import { parsePackages, platformFee, pruneWindowPackages, resolvePackages, type ConsultationPackage } from '../lib/packages';
import { EXPIRED_REASON, getFeePercent, getPaymentAccount, notifyHostOfRequest, releaseExpiredHolds } from '../server/core';
import { bookingZones, cleanTimeZone, formatInZone } from '../lib/when';

const MAX_PENDING_PER_GUEST = 2;
const TOPIC_MIN = 10;
const TOPIC_MAX = 1000;
/** Statuses that hold the host's slot (matches the partial unique index). */
const ACTIVE: ConsultationStatus[] = ['AWAITING_PAYMENT', 'PENDING', 'CONFIRMED'];

type Result<T = object> = ({ success: true } & T) | { success: false; error: string };

async function currentUser() {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  return db.user.findUnique({
    where: { id },
    select: { id: true, name: true, email: true, username: true, role: true, canConsult: true, status: true },
  });
}

/** Trimmed https URL, '' for empty, or null when invalid. */
function normalizeMeetingUrl(raw: string | undefined | null): string | null {
  const value = (raw ?? '').trim();
  if (!value) return '';
  if (value.length > 500) return null;
  try {
    return new URL(value).protocol === 'https:' ? value : null;
  } catch {
    return null;
  }
}

// Admins decide who may host (User.canConsult); existing bookings survive a revoke.
const canHost = (u: { canConsult: boolean } | null) => !!u && u.canConsult;

type StoredSettings = { weeklySlots: Prisma.JsonValue; dateOverrides: Prisma.JsonValue; packages: Prisma.JsonValue; timezone: string; durationMin: number; price: number };

/** Stored settings as windows + packages (settings from before packages get derived ones, see `resolvePackages`). */
function readSettings(raw: StoredSettings) {
  const parsed = parseWeeklySlots(raw.weeklySlots);
  const stored = parsePackages(raw.packages ?? []);
  const resolved = resolvePackages(stored.ok ? stored.packages : [], raw, {
    weeklySlots: parsed.ok ? parsed.slots : [],
    overrides: upcomingOverrides(raw.dateOverrides, raw.timezone),
  });
  return { ...resolved, timezone: raw.timezone, durationMin: raw.durationMin };
}

/** What readers see of a package. */
const publicPackage = ({ id, name, durationMin, price, description }: ConsultationPackage) => ({ id, name, durationMin, price, description: description ?? null });
export type PublicPackage = ReturnType<typeof publicPackage>;

/** Stored per-date overrides minus those already in the past (host zone). */
function upcomingOverrides(raw: Prisma.JsonValue, tz: string): DateOverrides {
  const parsed = parseDateOverrides(raw ?? {}, dateKeyInZone(new Date(), tz));
  return parsed.ok ? parsed.overrides : {};
}

async function hostBusyRanges(hostId: string, from: Date) {
  await releaseExpiredHolds();
  return db.consultation.findMany({
    where: { hostId, status: { in: ACTIVE }, endAt: { gt: from } },
    select: { startAt: true, endAt: true },
  });
}

/* ── Host settings ─────────────────────────────────────────── */

export type ConsultationSettingsInput = {
  enabled: boolean;
  intro: string;
  timezone: string;
  weeklySlots: WeeklySlot[];
  dateOverrides: DateOverrides;
  packages: ConsultationPackage[];
};

export async function getMyConsultationSettingsAction() {
  const user = await currentUser();
  if (!user) return null;
  const settings = await db.consultationSettings.findUnique({ where: { userId: user.id } });
  // Upcoming active bookings as host-zone { date: [30-min cells] }, so the calendar can show which slots are taken.
  const upcoming = settings ? await db.consultation.findMany({
    where: { hostId: user.id, status: { in: ACTIVE }, endAt: { gt: new Date() } },
    select: { startAt: true, endAt: true },
  }) : [];
  const bookedCells: Record<string, number[]> = {};
  for (const c of upcoming) {
    const tz = settings!.timezone;
    for (let t = c.startAt.getTime(); t < c.endAt.getTime(); t += 30 * 60_000) {
      const at = new Date(t);
      const key = dateKeyInZone(at, tz);
      const minute = Math.floor(minutesInZone(at, tz) / 30) * 30;
      const cells = (bookedCells[key] ??= []);
      if (!cells.includes(minute)) cells.push(minute);
    }
  }
  return {
    canHost: canHost(user),
    bookedCells,
    settings: settings && (() => {
      const { weeklySlots, overrides, packages } = readSettings(settings);
      return { enabled: settings.enabled, intro: settings.intro ?? '', timezone: settings.timezone, weeklySlots, dateOverrides: overrides, packages };
    })(),
    /** Fallback meeting link for older windows/bookings without their own. */
    defaultMeetingUrl: settings?.meetingUrl ?? '',
    paymentReady: !!(await getPaymentAccount()),
    feePercent: await getFeePercent(),
  };
}

export async function saveConsultationSettingsAction(input: ConsultationSettingsInput): Promise<Result> {
  const user = await currentUser();
  if (!user) return { success: false, error: 'Bạn cần đăng nhập' };
  if (!canHost(user)) return { success: false, error: 'Tài khoản của bạn chưa được admin cấp quyền nhận tư vấn' };

  const intro = (input.intro ?? '').trim();
  if (intro.length > 500) return { success: false, error: 'Lời giới thiệu tối đa 500 ký tự' };
  if (!isValidTimeZone(input.timezone)) return { success: false, error: 'Múi giờ không hợp lệ' };
  const packages = parsePackages(input.packages ?? []);
  if (!packages.ok) return { success: false, error: packages.error };

  const slots = parseWeeklySlots(input.weeklySlots);
  if (!slots.ok) return { success: false, error: slots.error };
  const overrides = parseDateOverrides(input.dateOverrides ?? {}, dateKeyInZone(new Date(), input.timezone));
  if (!overrides.ok) return { success: false, error: overrides.error };
  // Drop repeating windows whose period has already ended, and package ids that no longer exist.
  const today = dateKeyInZone(new Date(), input.timezone);
  const windows = pruneWindowPackages({ weeklySlots: slots.slots.filter(w => !w.until || w.until >= today), overrides: overrides.overrides }, packages.packages);

  if (packages.packages.some(p => p.price > 0) && !(await getPaymentAccount())) return { success: false, error: 'Hệ thống chưa có tài khoản nhận tiền nên chưa thể đặt giá. Hãy liên hệ quản trị viên.' };
  const anyDateHours = Object.values(windows.overrides).some(w => w.length > 0);
  if (input.enabled && windows.weeklySlots.length === 0 && !anyDateHours) return { success: false, error: 'Cần ít nhất một khung giờ rảnh để bật nhận tư vấn' };
  if (input.enabled && !packages.packages.some(p => p.active)) return { success: false, error: 'Cần ít nhất một gói tư vấn đang mở để bật nhận tư vấn' };

  // The legacy durationMin/price/meetingUrl columns are left as they are (fallbacks for older data).
  const data = {
    enabled: !!input.enabled,
    intro: intro || null,
    timezone: input.timezone,
    weeklySlots: windows.weeklySlots as unknown as Prisma.InputJsonValue,
    dateOverrides: windows.overrides as unknown as Prisma.InputJsonValue,
    packages: packages.packages as unknown as Prisma.InputJsonValue,
  };
  await db.consultationSettings.upsert({ where: { userId: user.id }, update: data, create: { userId: user.id, ...data } });
  revalidatePath('/consultations');
  revalidatePath(`/@${user.username || user.id}`);
  return { success: true };
}

/* ── Public booking ────────────────────────────────────────── */

/** Public info shown on a profile; null when the host isn't accepting bookings (or offers no package). */
export async function getPublicConsultationInfoAction(hostId: string) {
  const settings = await db.consultationSettings.findUnique({
    where: { userId: hostId },
    include: { user: { select: { role: true, canConsult: true, status: true } } },
  });
  if (!settings?.enabled || settings.user.status !== 'ACTIVE' || !canHost(settings.user)) return null;
  const packages = readSettings(settings).packages.filter(p => p.active).map(publicPackage);
  if (packages.length === 0) return null;
  return { intro: settings.intro, timezone: settings.timezone, packages };
}

export type SlotOption = { start: string; taken: boolean; durationMin: number };

/**
 * Start times of one package for the next two weeks. Taken ones are included (flagged) so the booking
 * calendar can show them greyed out; no details about who booked them are exposed.
 */
export async function getAvailableSlotsAction(hostId: string, packageId: string): Promise<SlotOption[]> {
  if (typeof hostId !== 'string' || !hostId || typeof packageId !== 'string') return [];
  const settings = await db.consultationSettings.findUnique({
    where: { userId: hostId },
    include: { user: { select: { role: true, canConsult: true, status: true } } },
  });
  if (!settings?.enabled || settings.user.status !== 'ACTIVE' || !canHost(settings.user)) return [];
  const cfg = readSettings(settings);
  const pkg = cfg.packages.find(p => p.id === packageId && p.active);
  if (!pkg) return [];
  const now = new Date();
  const busy = await hostBusyRanges(hostId, now);
  return generateSlotStates({ ...cfg, pkg, now, busy }).map(s => ({ start: s.start.toISOString(), taken: s.taken, durationMin: s.durationMin }));
}

export type PaymentInstructions = { code: string; amount: number; account: PaymentAccount; holdUntil: string | null; reported: boolean };

export async function requestConsultationAction(input: { hostId: string; packageId: string; startAt: string; topic: string; timezone?: string }): Promise<Result<{ id: string; payment: PaymentInstructions | null }>> {
  const guest = await currentUser();
  if (!guest || guest.status !== 'ACTIVE') return { success: false, error: 'Bạn cần đăng nhập để đặt lịch' };
  if (guest.id === input.hostId) return { success: false, error: 'Bạn không thể tự đặt lịch với chính mình' };

  const topic = (input.topic ?? '').trim();
  if (topic.length < TOPIC_MIN) return { success: false, error: `Hãy mô tả câu hỏi của bạn (ít nhất ${TOPIC_MIN} ký tự)` };
  if (topic.length > TOPIC_MAX) return { success: false, error: `Nội dung tối đa ${TOPIC_MAX} ký tự` };

  const startAt = new Date(input.startAt);
  if (Number.isNaN(startAt.getTime())) return { success: false, error: 'Thời gian không hợp lệ' };

  const settings = await db.consultationSettings.findUnique({
    where: { userId: input.hostId },
    include: { user: { select: { id: true, name: true, email: true, username: true, role: true, canConsult: true, status: true } } },
  });
  const host = settings?.user;
  if (!settings?.enabled || !host || host.status !== 'ACTIVE' || !canHost(host)) return { success: false, error: 'Tác giả hiện không nhận tư vấn' };

  await releaseExpiredHolds();
  const pending = await db.consultation.count({ where: { guestId: guest.id, status: { in: ['AWAITING_PAYMENT', 'PENDING'] }, startAt: { gt: new Date() } } });
  if (pending >= MAX_PENDING_PER_GUEST) return { success: false, error: `Bạn đang có ${pending} yêu cầu chờ xác nhận. Hãy chờ phản hồi trước khi đặt thêm.` };

  const cfg = readSettings(settings);
  const pkg = cfg.packages.find(p => p.id === input.packageId && p.active);
  if (!pkg) return { success: false, error: 'Gói tư vấn này không còn mở. Hãy chọn gói khác.' };
  const now = new Date();
  const busy = await hostBusyRanges(host.id, now);
  const slot = findBookableSlot(startAt, { ...cfg, pkg, now, busy });
  if (!slot) return { success: false, error: 'Khung giờ này không còn trống. Hãy chọn giờ khác.' };
  const endAt = new Date(startAt.getTime() + pkg.durationMin * 60_000);

  // Paid sessions hold the slot until the transfer is confirmed; the host is only asked after that.
  const price = pkg.price;
  const account = price > 0 ? await getPaymentAccount() : null;
  if (price > 0 && !account) return { success: false, error: 'Hệ thống tạm thời chưa nhận thanh toán. Hãy thử lại sau.' };
  const fee = price > 0 ? platformFee(price, await getFeePercent()) : 0;

  const guestTimezone = cleanTimeZone(input.timezone);
  const taken = { success: false as const, error: 'Khung giờ này vừa có người đặt. Hãy chọn giờ khác.' };
  let created: { id: string; paymentCode: string | null; createdAt: Date } | null = null;
  for (let attempt = 0; attempt < 3 && !created; attempt++) {
    try {
      created = await db.$transaction(async tx => {
        // Sessions of different lengths can overlap without sharing a start time, which the unique index
        // can't catch: serialize bookings per host and re-check for overlaps inside the lock.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`consultation:${host.id}`}))`;
        const clash = await tx.consultation.findFirst({
          where: { hostId: host.id, status: { in: ACTIVE }, startAt: { lt: endAt }, endAt: { gt: startAt } },
          select: { id: true },
        });
        if (clash) return null;
        return tx.consultation.create({
          // The window's link is kept for the host's accept form; guests only see it once confirmed.
          data: {
            hostId: host.id, guestId: guest.id, guestTimezone, startAt, endAt, topic, meetingUrl: slot.meetingUrl ?? null,
            packageName: pkg.name, price, platformFee: fee,
            ...(price > 0 && { status: 'AWAITING_PAYMENT', paymentCode: generatePaymentCode(randomInt) }),
          },
          select: { id: true, paymentCode: true, createdAt: true },
        });
      });
      if (!created) return taken;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        // Payment code collision (very rare): try a new code. Otherwise someone grabbed the slot a moment ago.
        if (String(err.meta?.target ?? '').includes('paymentCode') || JSON.stringify(err.meta ?? {}).includes('paymentCode')) continue;
        return taken;
      }
      throw err;
    }
  }
  if (!created) return { success: false, error: 'Không tạo được mã thanh toán, hãy thử lại' };

  if (price === 0) void notifyHostOfRequest({ host, guestName: guest.name, startAt, topic, timezone: cfg.timezone, guestTimezone, packageName: pkg.name });
  revalidatePath('/consultations');
  return {
    success: true,
    id: created.id,
    payment: account && created.paymentCode ? {
      code: created.paymentCode, amount: price, account, reported: false,
      holdUntil: new Date(created.createdAt.getTime() + PAYMENT_HOLD_MINUTES * 60_000).toISOString(),
    } : null,
  };
}

/* ── Guest payment ─────────────────────────────────────────── */

/** Transfer details for one of the guest's held bookings (to reopen the QR later). */
export async function getPaymentInstructionsAction(id: string): Promise<Result<{ payment: PaymentInstructions }>> {
  const user = await currentUser();
  if (!user) return { success: false, error: 'Bạn cần đăng nhập' };
  await releaseExpiredHolds();
  const c = await db.consultation.findUnique({ where: { id }, select: { guestId: true, status: true, price: true, paymentCode: true, paymentReportedAt: true, createdAt: true } });
  if (!c || c.guestId !== user.id) return { success: false, error: 'Không tìm thấy lịch hẹn' };
  if (c.status !== 'AWAITING_PAYMENT' || !c.paymentCode) return { success: false, error: 'Lịch hẹn này không còn chờ thanh toán' };
  const account = await getPaymentAccount();
  if (!account) return { success: false, error: 'Hệ thống tạm thời chưa nhận thanh toán' };
  return {
    success: true,
    payment: {
      code: c.paymentCode, amount: c.price, account, reported: !!c.paymentReportedAt,
      holdUntil: c.paymentReportedAt ? null : new Date(c.createdAt.getTime() + PAYMENT_HOLD_MINUTES * 60_000).toISOString(),
    },
  };
}

/**
 * Guest says they've transferred: the hold no longer expires and admins are asked to check. A report on
 * a hold that already expired is still recorded, so an admin can match the money and refund it.
 */
export async function reportPaymentAction(id: string): Promise<Result<{ late: boolean }>> {
  const user = await currentUser();
  if (!user) return { success: false, error: 'Bạn cần đăng nhập' };
  await releaseExpiredHolds();
  const c = await db.consultation.findUnique({ where: { id }, select: { guestId: true, status: true, paymentCode: true, price: true, paymentReportedAt: true, paidAt: true, declineReason: true } });
  if (!c || c.guestId !== user.id || !c.paymentCode) return { success: false, error: 'Không tìm thấy lịch hẹn' };
  if (c.paymentReportedAt) return { success: true, late: c.status !== 'AWAITING_PAYMENT' };
  const late = c.status === 'CANCELLED' && c.declineReason === EXPIRED_REASON && !c.paidAt;
  if (c.status !== 'AWAITING_PAYMENT' && !late) return { success: false, error: 'Lịch hẹn này không còn chờ thanh toán' };

  const updated = await db.consultation.updateMany({ where: { id, status: c.status, paymentReportedAt: null }, data: { paymentReportedAt: new Date() } });
  if (updated.count === 0) return { success: false, error: 'Lịch hẹn vừa thay đổi, hãy tải lại trang' };

  const admins = await db.user.findMany({ where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true } });
  for (const a of admins) {
    void createNotificationAction(a.id, 'CONSULTATION_PAYMENT_REPORTED', `${user.name} báo đã chuyển khoản${late ? ' (sau khi hết giờ giữ chỗ)' : ''}`, {
      message: `${c.paymentCode} · ${c.price.toLocaleString('vi-VN')}đ`, link: '/admin/payments',
    });
  }
  revalidatePath('/consultations');
  revalidatePath('/admin/payments');
  return { success: true, late };
}

/* ── Responding & cancelling ───────────────────────────────── */

async function loadForParticipant(id: string) {
  return db.consultation.findUnique({
    where: { id },
    include: {
      host: { select: { id: true, name: true, email: true, consultationSettings: { select: { timezone: true, meetingUrl: true } } } },
      guest: { select: { id: true, name: true, email: true } },
    },
  });
}

/**
 * Accept or decline a pending request. On accept, `meetingUrl` is this session's link; when empty the
 * host's default link is used, and one of the two is required.
 */
export async function respondConsultationAction(id: string, decision: 'accept' | 'decline', reason?: string, meetingUrl?: string): Promise<Result> {
  const user = await currentUser();
  if (!user) return { success: false, error: 'Bạn cần đăng nhập' };
  const c = await loadForParticipant(id);
  if (!c || c.hostId !== user.id) return { success: false, error: 'Không tìm thấy lịch hẹn' };
  if (c.status !== 'PENDING') return { success: false, error: 'Lịch hẹn này đã được xử lý' };
  if (decision === 'accept' && c.startAt <= new Date()) return { success: false, error: 'Đã quá giờ hẹn, không thể chấp nhận' };

  let link: string | null = null;
  if (decision === 'accept') {
    const given = normalizeMeetingUrl(meetingUrl);
    if (given === null) return { success: false, error: 'Link họp phải là đường dẫn https:// hợp lệ' };
    link = given || c.meetingUrl || c.host.consultationSettings?.meetingUrl || null;
    if (!link) return { success: false, error: 'Hãy nhập link Meet/Zoom cho buổi này' };
  }

  const declineReason = decision === 'decline' ? (reason ?? '').trim().slice(0, 300) || null : null;
  // Guard against double-processing with a conditional update.
  const updated = await db.consultation.updateMany({
    where: { id, status: 'PENDING' },
    data: decision === 'accept' ? { status: 'CONFIRMED', meetingUrl: link } : { status: 'DECLINED', declineReason },
  });
  if (updated.count === 0) return { success: false, error: 'Lịch hẹn này đã được xử lý' };

  const zones = bookingZones(c);
  const when = formatInZone(c.startAt, zones.guest, zones.host);
  if (decision === 'accept') {
    void createNotificationAction(c.guestId, 'CONSULTATION_CONFIRMED', `${c.host.name} đã xác nhận lịch tư vấn`, { message: when, link: '/consultations' });
    if (c.guest.email) void sendConsultationEmail({
      to: c.guest.email, subject: `Lịch tư vấn với ${c.host.name} đã được xác nhận`, heading: 'Lịch tư vấn đã được xác nhận 🎉',
      lines: [`**${c.host.name}** đã xác nhận buổi trò chuyện vào **${when}**.`, `Link họp: **${link}**`, 'File lịch (.ics) có trong trang Lịch hẹn của bạn.'],
      ctaUrl: `${SITE_URL}/consultations`, ctaLabel: 'Xem lịch hẹn',
    });
  } else {
    void createNotificationAction(c.guestId, 'CONSULTATION_DECLINED', `${c.host.name} không thể nhận lịch tư vấn`, { message: declineReason ?? when, link: '/consultations' });
    if (c.guest.email) void sendConsultationEmail({
      to: c.guest.email, subject: `${c.host.name} không thể nhận lịch tư vấn`, heading: 'Lịch tư vấn chưa thể diễn ra',
      lines: [`**${c.host.name}** không thể nhận buổi trò chuyện vào **${when}**.`, ...(declineReason ? [`Lời nhắn: ${declineReason}`] : []), ...(c.paidAt ? ['Khoản thanh toán của bạn sẽ được **hoàn lại**.'] : []), 'Bạn có thể chọn một khung giờ khác.'],
      ctaUrl: `${SITE_URL}/consultations`, ctaLabel: 'Xem lịch hẹn',
    });
  }
  revalidatePath('/consultations');
  revalidatePath('/admin/payments');
  return { success: true };
}

/**
 * Host ends a session that is under way (e.g. it finished early). The end time becomes now, so it counts
 * as taken place everywhere: the list, earnings and reviews. Not before it starts, so a paid session can't
 * be marked done (and earned) without happening.
 */
export async function completeConsultationAction(id: string): Promise<Result> {
  const user = await currentUser();
  if (!user) return { success: false, error: 'Bạn cần đăng nhập' };
  const c = await loadForParticipant(id);
  if (!c || c.hostId !== user.id) return { success: false, error: 'Không tìm thấy lịch hẹn' };
  const now = new Date();
  if (c.status !== 'CONFIRMED') return { success: false, error: 'Chỉ đánh dấu xong được buổi đã xác nhận' };
  if (c.startAt > now) return { success: false, error: 'Buổi tư vấn chưa bắt đầu' };
  if (c.endAt <= now) return { success: true };

  const updated = await db.consultation.updateMany({ where: { id, status: 'CONFIRMED', endAt: { gt: now } }, data: { endAt: now } });
  if (updated.count === 0) return { success: false, error: 'Lịch hẹn này đã thay đổi, hãy tải lại trang' };

  void createNotificationAction(c.guestId, 'CONSULTATION_CONFIRMED', `${user.name} đã đánh dấu buổi tư vấn hoàn thành`, {
    message: 'Hãy đánh giá buổi học để giúp người tư vấn và những người đến sau.', link: '/consultations',
  });
  if (c.guest.email) void sendConsultationEmail(completedEmail({ to: c.guest.email, hostName: user.name ?? 'Người tư vấn', when: formatInZone(c.startAt, bookingZones(c).guest, bookingZones(c).host) }));
  revalidatePath('/consultations');
  return { success: true };
}

/** Host changes the meeting link of a confirmed, upcoming booking; the guest is notified. */
export async function updateConsultationLinkAction(id: string, meetingUrl: string): Promise<Result> {
  const user = await currentUser();
  if (!user) return { success: false, error: 'Bạn cần đăng nhập' };
  const link = normalizeMeetingUrl(meetingUrl);
  if (!link) return { success: false, error: 'Link họp phải là đường dẫn https:// hợp lệ' };
  const c = await loadForParticipant(id);
  if (!c || c.hostId !== user.id) return { success: false, error: 'Không tìm thấy lịch hẹn' };
  if (c.status !== 'CONFIRMED' || c.endAt <= new Date()) return { success: false, error: 'Chỉ sửa được link của lịch đã xác nhận và chưa diễn ra' };
  if (link === c.meetingUrl) return { success: true };

  const updated = await db.consultation.updateMany({ where: { id, status: 'CONFIRMED' }, data: { meetingUrl: link } });
  if (updated.count === 0) return { success: false, error: 'Lịch hẹn này đã thay đổi, hãy tải lại trang' };

  const zones = bookingZones(c);
  const when = formatInZone(c.startAt, zones.guest, zones.host);
  void createNotificationAction(c.guestId, 'CONSULTATION_CONFIRMED', `${c.host.name} đã cập nhật link họp`, { message: when, link: '/consultations' });
  if (c.guest.email) void sendConsultationEmail({
    to: c.guest.email, subject: `Link họp mới cho buổi tư vấn với ${c.host.name}`, heading: 'Link họp đã được cập nhật',
    lines: [`Buổi trò chuyện vào **${when}** có link họp mới:`, `**${link}**`],
    ctaUrl: `${SITE_URL}/consultations`, ctaLabel: 'Xem lịch hẹn',
  });
  revalidatePath('/consultations');
  return { success: true };
}

export async function cancelConsultationAction(id: string): Promise<Result> {
  const user = await currentUser();
  if (!user) return { success: false, error: 'Bạn cần đăng nhập' };
  const c = await loadForParticipant(id);
  if (!c || (c.hostId !== user.id && c.guestId !== user.id)) return { success: false, error: 'Không tìm thấy lịch hẹn' };
  if (!ACTIVE.includes(c.status)) return { success: false, error: 'Lịch hẹn này không thể hủy' };
  if (c.status === 'AWAITING_PAYMENT' && c.guestId !== user.id) return { success: false, error: 'Không tìm thấy lịch hẹn' };
  // Once a transfer is reported the admin decides (confirm or release), so the money is never lost track of.
  if (c.status === 'AWAITING_PAYMENT' && c.paymentReportedAt) return { success: false, error: 'Khoản chuyển của bạn đang được đối chiếu, hãy chờ quản trị viên xử lý' };
  if (c.startAt <= new Date()) return { success: false, error: 'Lịch hẹn đã bắt đầu, không thể hủy' };

  const updated = await db.consultation.updateMany({
    where: { id, status: c.status, ...(c.status === 'AWAITING_PAYMENT' && { paymentReportedAt: null }) },
    data: { status: 'CANCELLED', cancelledById: user.id },
  });
  if (updated.count === 0) return { success: false, error: 'Lịch hẹn này không thể hủy' };

  revalidatePath('/admin/payments');
  // An unpaid hold was never shown to the host, so there's no one to tell.
  if (c.status === 'AWAITING_PAYMENT') { revalidatePath('/consultations'); return { success: true }; }
  const other = c.hostId === user.id ? c.guest : c.host;
  const zones = bookingZones(c);
  const when = other.id === c.guestId ? formatInZone(c.startAt, zones.guest, zones.host) : formatInZone(c.startAt, zones.host, zones.guest);
  void createNotificationAction(other.id, 'CONSULTATION_CANCELLED', `${user.name} đã hủy lịch tư vấn`, { message: when, link: '/consultations' });
  if (other.email) void sendConsultationEmail({
    to: other.email, subject: `${user.name} đã hủy lịch tư vấn`, heading: 'Lịch tư vấn đã bị hủy',
    lines: [`**${user.name}** đã hủy buổi trò chuyện vào **${when}**.`, ...(c.paidAt && other.id === c.guestId ? ['Khoản thanh toán của bạn sẽ được **hoàn lại**.'] : [])],
    ctaUrl: `${SITE_URL}/consultations`, ctaLabel: 'Xem lịch hẹn',
  });
  revalidatePath('/consultations');
  return { success: true };
}

/* ── Listing ───────────────────────────────────────────────── */

export type ConsultationListItem = {
  id: string;
  role: 'host' | 'guest';
  startAt: string;
  endAt: string;
  topic: string;
  status: ConsultationStatus;
  declineReason: string | null;
  cancelledByMe: boolean;
  /** Only revealed to both parties once confirmed. */
  meetingUrl: string | null;
  /** Host-only: link to prefill when accepting a pending request (from the booked window or the default). */
  suggestedMeetingUrl: string | null;
  other: { id: string; name: string; username: string | null; image: string | null };
  /** Host-only: the guest's zone at booking, to show their local time when it differs. */
  guestTimezone: string | null;
  /** Package name at booking time (null on older bookings). */
  packageName: string | null;
  /** VND paid/owed; 0 = free. */
  price: number;
  /** Guest-only while awaiting payment. */
  paymentCode: string | null;
  paymentReported: boolean;
  /** When an unreported hold is released. */
  holdUntil: string | null;
  paid: boolean;
  refunded: boolean;
  /** Past or cancelled with no money still in flight: the viewer may remove it from their list. */
  hideable: boolean;
  /** Confirmed and ended: both sides may review the session. */
  reviewable: boolean;
  myReview: { score: number; comment: string } | null;
  /** What the other side wrote about the viewer for this session. */
  theirReview: { score: number; comment: string } | null;
};

const pickReview = (v?: { score: number; comment: string }) => (v ? { score: v.score, comment: v.comment } : null);

export async function getMyConsultationsAction(): Promise<ConsultationListItem[]> {
  const user = await currentUser();
  if (!user) return [];
  await releaseExpiredHolds();
  const since = new Date(Date.now() - 30 * 24 * 60 * 60_000);
  const rows = await db.consultation.findMany({
    // Hosts only see paid-flow bookings once the transfer has been confirmed.
    where: {
      startAt: { gte: since },
      OR: [{ guestId: user.id, hiddenByGuest: false }, { hostId: user.id, hiddenByHost: false, OR: [{ price: 0 }, { paidAt: { not: null } }] }],
    },
    orderBy: { startAt: 'asc' },
    take: 200,
    include: {
      host: { select: { id: true, name: true, username: true, image: true, consultationSettings: { select: { meetingUrl: true } } } },
      guest: { select: { id: true, name: true, username: true, image: true } },
      reviews: { select: { authorId: true, score: true, comment: true } },
    },
  });
  const now = new Date();
  return rows.map(r => {
    const role = r.hostId === user.id ? 'host' : 'guest';
    const other = role === 'host' ? r.guest : r.host;
    return {
      id: r.id,
      role,
      startAt: r.startAt.toISOString(),
      endAt: r.endAt.toISOString(),
      topic: r.topic,
      status: r.status,
      declineReason: r.declineReason,
      cancelledByMe: r.cancelledById === user.id,
      // Per-booking link; older bookings fall back to the host's default.
      meetingUrl: r.status === 'CONFIRMED' ? r.meetingUrl ?? r.host.consultationSettings?.meetingUrl ?? null : null,
      suggestedMeetingUrl: role === 'host' && r.status === 'PENDING' ? r.meetingUrl ?? r.host.consultationSettings?.meetingUrl ?? null : null,
      other: { id: other.id, name: other.name, username: other.username, image: other.image },
      guestTimezone: role === 'host' ? r.guestTimezone : null,
      packageName: r.packageName,
      price: r.price,
      paymentCode: role === 'guest' && r.status === 'AWAITING_PAYMENT' ? r.paymentCode : null,
      paymentReported: !!r.paymentReportedAt,
      holdUntil: r.status === 'AWAITING_PAYMENT' && !r.paymentReportedAt ? new Date(r.createdAt.getTime() + PAYMENT_HOLD_MINUTES * 60_000).toISOString() : null,
      paid: !!r.paidAt,
      refunded: !!r.refundedAt,
      hideable: canHideConsultation(r),
      reviewable: r.status === 'CONFIRMED' && r.endAt <= now,
      myReview: pickReview(r.reviews.find(v => v.authorId === user.id)),
      theirReview: pickReview(r.reviews.find(v => v.authorId !== user.id)),
    };
  });
}

/** Removes past or cancelled bookings from the caller's own list; the other side and admins still see them. */
export async function hideConsultationsAction(ids: string[]): Promise<Result<{ hidden: number }>> {
  const user = await currentUser();
  if (!user) return { success: false, error: 'Bạn cần đăng nhập' };
  const list = [...new Set((Array.isArray(ids) ? ids : []).map(String))].slice(0, 200);
  if (list.length === 0) return { success: false, error: 'Chưa chọn lịch hẹn nào' };

  const rows = await db.consultation.findMany({
    where: { id: { in: list }, OR: [{ hostId: user.id }, { guestId: user.id }] },
    select: { id: true, hostId: true, status: true, endAt: true, paidAt: true, refundedAt: true, paymentReportedAt: true },
  });
  const ok = rows.filter(r => canHideConsultation(r));
  if (ok.length === 0) return { success: false, error: 'Lịch hẹn này chưa thể xoá' };
  const asHost = ok.filter(r => r.hostId === user.id).map(r => r.id);
  const asGuest = ok.filter(r => r.hostId !== user.id).map(r => r.id);
  await db.$transaction([
    db.consultation.updateMany({ where: { id: { in: asHost }, hostId: user.id }, data: { hiddenByHost: true } }),
    db.consultation.updateMany({ where: { id: { in: asGuest }, guestId: user.id }, data: { hiddenByGuest: true } }),
  ]);
  revalidatePath('/consultations');
  return { success: true, hidden: ok.length };
}
