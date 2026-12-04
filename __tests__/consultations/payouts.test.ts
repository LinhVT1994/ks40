import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closedPeriod, parsePayoutSchedule, payoutDateLabel, payoutPlan, periodDue, shiftMonth } from '@/features/consultations/lib/payouts';

vi.mock('resend', () => ({ Resend: class { emails = { send: vi.fn() }; } }));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/auth', () => ({ auth: vi.fn() }));
vi.mock('@/lib/authorization', () => ({ requireAdmin: vi.fn().mockResolvedValue({ id: 'admin' }) }));
vi.mock('@/lib/notifications', () => ({ createNotificationAction: vi.fn() }));
vi.mock('@/lib/email', async () => ({ ...(await vi.importActual<object>('@/lib/email')), sendConsultationEmail: vi.fn() }));
vi.mock('@/lib/db', () => {
  const tx = {
    $executeRaw: vi.fn(),
    consultation: { findMany: vi.fn(), updateMany: vi.fn() },
    orderItem: { findMany: vi.fn(), updateMany: vi.fn() },
    donation: { findMany: vi.fn(), updateMany: vi.fn() },
    consultationPayout: { findMany: vi.fn(), create: vi.fn() },
  };
  return { db: {
    user: { findUnique: vi.fn() },
    siteConfig: { findUnique: vi.fn(), upsert: vi.fn() },
    $transaction: vi.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
    __tx: tx,
  } };
});

import { db } from '@/lib/db';
import { sendConsultationEmail } from '@/lib/email';
import { payAllMonthlyAction, payMonthlyAction, savePayoutScheduleAction } from '@/features/consultations/actions/earnings';

// Times are UTC; Vietnam is UTC+7.
const row = (endAt: string, price = 100_000, fee = 10_000, over: object = {}) => ({
  price, platformFee: fee, status: 'CONFIRMED', endAt: new Date(endAt), paidAt: new Date('2026-01-01T00:00:00Z'), refundedAt: null, ...over,
});
const NOW = new Date('2026-12-03T03:00:00Z'); // 3 Dec, 10:00 in Vietnam
const schedule = { day: 10, minimum: 100_000 };

describe('months', () => {
  it('uses Vietnam time and handles year ends', () => {
    expect(closedPeriod(new Date('2026-11-30T18:00:00Z'))).toBe('2026-11'); // already 1 Dec in Vietnam
    expect(closedPeriod(new Date('2026-11-30T16:00:00Z'))).toBe('2026-10');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(payoutDateLabel('2026-12', 5)).toBe('05/01/2027');
  });
  it('accepts only days 1–28 and sane minimums', () => {
    expect(parsePayoutSchedule({ day: 10, minimum: 0 })).toEqual({ day: 10, minimum: 0 });
    expect(parsePayoutSchedule({ day: 31, minimum: 0 })).toBeNull();
    expect(parsePayoutSchedule({ day: 10, minimum: -1 })).toBeNull();
  });
});

describe('periodDue', () => {
  const rows = [
    row('2026-10-15T05:00:00Z', 100_000, 10_000, { id: 'oct' }), // October: 90k, rolled over
    row('2026-11-30T16:30:00Z', 100_000, 10_000, { id: 'nov' }), // 30 Nov 23:30 in Vietnam: November
    row('2026-11-30T17:30:00Z', 100_000, 10_000, { id: 'dec' }), // 1 Dec 00:30 in Vietnam: December
    row('2026-11-10T05:00:00Z', 200_000, 0, { id: 'cxl', status: 'CANCELLED' }), // refunded, never counts
    row('2026-09-10T05:00:00Z', 50_000, 0, { id: 'old', payoutId: 'p0' }), // paid in an earlier payout
  ];
  const ids = (d: { items: object[] }) => d.items.map(r => (r as { id?: string }).id);
  it('covers every unpaid item through the month, older months included', () => {
    const d = periodDue(rows, [{ amount: 50_000, period: '2026-09' }], '2026-11', NOW);
    expect(ids(d)).toEqual(['oct', 'nov']);
    expect(d).toMatchObject({ itemsTotal: 180_000, earnedInMonth: 90_000, credit: 0, amount: 180_000, paid: false });
  });
  it('takes money paid outside the monthly run off the amount, never below zero', () => {
    expect(periodDue(rows, [{ amount: 50_000, period: '2026-09' }, { amount: 30_000, period: null }], '2026-11', NOW)).toMatchObject({ credit: 30_000, amount: 150_000 });
    expect(periodDue(rows, [{ amount: 999_000, period: null }], '2026-11', NOW).amount).toBe(0);
  });
  it('knows when the month was already paid', () => {
    expect(periodDue(rows, [{ amount: 180_000, period: '2026-11' }], '2026-11', NOW).paid).toBe(true);
  });
});

describe('payoutPlan', () => {
  it('shows last month as the next payout while it is unpaid', () => {
    const plan = payoutPlan([row('2026-11-12T05:00:00Z', 300_000, 30_000), row('2026-12-02T05:00:00Z')], [], NOW, schedule);
    expect(plan.next).toEqual({ period: '2026-11', date: '10/12/2026', amount: 270_000, belowMinimum: false, overdue: false });
    expect(plan.accruing).toBe(90_000);
  });
  it('rolls a month under the minimum into this one, and flags late payouts', () => {
    const small = payoutPlan([row('2026-11-12T05:00:00Z', 50_000, 0)], [], NOW, schedule);
    expect(small.next).toMatchObject({ period: '2026-12', date: '10/01/2027', amount: 50_000, belowMinimum: true });
    const late = payoutPlan([row('2026-11-12T05:00:00Z', 300_000, 0)], [], new Date('2026-12-12T03:00:00Z'), schedule);
    expect(late.next).toMatchObject({ period: '2026-11', overdue: true });
  });
  it('moves on to this month once last month is paid', () => {
    const plan = payoutPlan([row('2026-11-12T05:00:00Z', 300_000, 0, { payoutId: 'p1' })], [{ amount: 300_000, period: '2026-11' }], NOW, schedule);
    expect(plan.next).toMatchObject({ period: '2026-12', amount: 0 });
  });
});

describe('payMonthlyAction', () => {
  type Fn = ReturnType<typeof vi.fn>;
  type Tx = { consultation: { findMany: Fn; updateMany: Fn }; orderItem: { findMany: Fn; updateMany: Fn }; donation: { findMany: Fn; updateMany: Fn }; consultationPayout: { findMany: Fn; create: Fn } };
  const m = db as unknown as { user: { findUnique: Fn }; siteConfig: { upsert: Fn }; __tx: Tx };
  const session = (id: string, endAt: string, price: number, fee: number) => ({ id, hostId: 'h', startAt: new Date(endAt), packageName: 'Buổi tư vấn', guest: { name: 'Trò ' + id }, ...row(endAt, price, fee) });
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    m.user.findUnique.mockResolvedValue({ id: 'h', name: 'Tác giả', email: 'h@x', consultationSettings: { payoutAccount: { bankBin: '970436', accountNumber: '0123456789', accountName: 'TAC GIA' } } });
    m.__tx.orderItem.findMany.mockResolvedValue([{ id: 'sale', sellerId: 'h', title: 'Revit MCP', price: 200_000, platformFee: 20_000, payoutId: null, order: { status: 'PAID', paidAt: new Date('2026-11-20T05:00:00Z'), refundedAt: null, buyer: { name: 'Người mua' } } }]);
    m.__tx.donation.findMany.mockResolvedValue([{ id: 'gift', recipientId: 'h', amount: 50_000, platformFee: 5_000, status: 'PAID', paidAt: new Date('2026-11-25T05:00:00Z'), refundedAt: null, payoutId: null, anonymous: true, donor: { name: 'Bạn đọc' }, article: { title: 'Bài hay' } }]);
    m.__tx.consultation.findMany.mockResolvedValue([
      session('oct', '2026-10-15T05:00:00Z', 100_000, 10_000),
      session('nov', '2026-11-12T05:00:00Z', 300_000, 30_000),
      session('dec', '2026-12-02T05:00:00Z', 100_000, 10_000),
    ]);
    m.__tx.consultationPayout.findMany.mockResolvedValue([]);
    m.__tx.consultationPayout.create.mockResolvedValue({ id: 'p-nov' });
  });
  afterEach(() => vi.useRealTimers());

  it('pays every unpaid item through last month and marks each of them paid by this payout', async () => {
    expect(await payMonthlyAction({ hostId: 'h', period: '2026-11' })).toEqual({ success: true, amount: 585_000 });
    expect(m.__tx.consultationPayout.create).toHaveBeenCalledWith({ data: { hostId: 'h', amount: 585_000, period: '2026-11', note: 'Thu nhập tháng 11/2026', createdById: 'admin' } });
    expect(m.__tx.consultation.updateMany).toHaveBeenCalledWith({ where: { id: { in: ['nov', 'oct'] }, payoutId: null }, data: { payoutId: 'p-nov' } });
    expect(m.__tx.orderItem.updateMany).toHaveBeenCalledWith({ where: { id: { in: ['sale'] }, payoutId: null }, data: { payoutId: 'p-nov' } });
    expect(m.__tx.donation.updateMany).toHaveBeenCalledWith({ where: { id: { in: ['gift'] }, payoutId: null }, data: { payoutId: 'p-nov' } });
    const mail = vi.mocked(sendConsultationEmail).mock.calls[0][0];
    expect(mail.subject).toBe('Thu nhập tháng 11/2026: đã chuyển 585.000đ');
    expect(mail.lines.join('\n')).toContain('**6789**');
    expect(mail.lines.join('\n')).toContain('Revit MCP · Người mua: **180.000đ**');
    // An anonymous donation never shows the donor's name.
    expect(mail.lines.join('\n')).toContain('Ủng hộ · Ẩn danh: **45.000đ**');
  });
  it('refuses a second payout for the same month, another month, nothing left, or no bank account', async () => {
    m.__tx.consultationPayout.findMany.mockResolvedValue([{ amount: 585_000, period: '2026-11' }]);
    expect((await payMonthlyAction({ hostId: 'h', period: '2026-11' })).success).toBe(false);
    expect((await payMonthlyAction({ hostId: 'h', period: '2026-10' })).success).toBe(false);
    m.__tx.consultationPayout.findMany.mockResolvedValue([]);
    m.__tx.consultation.findMany.mockResolvedValue([]);
    m.__tx.orderItem.findMany.mockResolvedValue([]);
    m.__tx.donation.findMany.mockResolvedValue([]);
    expect(await payMonthlyAction({ hostId: 'h', period: '2026-11' })).toEqual({ success: false, error: 'Tác giả không còn khoản nào phải trả cho kỳ này' });
    m.user.findUnique.mockResolvedValue({ id: 'h', name: 'Tác giả', email: 'h@x', consultationSettings: null });
    expect(await payMonthlyAction({ hostId: 'h', period: '2026-11' })).toEqual({ success: false, error: 'Tác giả chưa có tài khoản nhận tiền' });
    expect(m.__tx.consultationPayout.create).not.toHaveBeenCalled();
  });
  it('pays several creators at once and reports the ones that failed', async () => {
    m.user.findUnique
      .mockResolvedValueOnce({ id: 'h', name: 'Tác giả', email: null, consultationSettings: { payoutAccount: { bankBin: '970436', accountNumber: '0123456789', accountName: 'TAC GIA' } } })
      .mockResolvedValueOnce(null);
    expect(await payAllMonthlyAction({ hostIds: ['h', 'ghost'], period: '2026-11' })).toEqual({ success: false, paid: 1, amount: 585_000, errors: ['Không tìm thấy tác giả'] });
  });
  it('validates the schedule', async () => {
    expect((await savePayoutScheduleAction({ day: 29, minimum: 0 })).success).toBe(false);
    expect(await savePayoutScheduleAction({ day: 5, minimum: 200_000 })).toEqual({ success: true });
    expect(m.siteConfig.upsert).toHaveBeenCalledWith(expect.objectContaining({ update: { value: { day: 5, minimum: 200_000 } } }));
  });
});
