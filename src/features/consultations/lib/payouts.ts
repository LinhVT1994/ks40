/**
 * Monthly payouts. Pure functions — safe on server and client.
 *
 * Everything a creator earns in a calendar month (Vietnam time) is paid on a fixed day of the next month.
 * The amount for a month is cumulative: earned up to the end of that month minus everything already paid,
 * so a month below the minimum, a partial or a one-off payout simply rolls into the next one.
 */
import { earningState, hostShare, type EarningRow } from './earnings';
import { dateKeyInZone } from './slots';

export const PAYOUT_CONFIG_KEY = 'payout_schedule';
export const PAYOUT_TZ = 'Asia/Ho_Chi_Minh';

export type PayoutSchedule = {
  /** Day of the month payouts go out (1–28, so every month has it). */
  day: number;
  /** Amounts below this wait for the next month. */
  minimum: number;
};

export const DEFAULT_PAYOUT_SCHEDULE: PayoutSchedule = { day: 10, minimum: 100_000 };
export const PAYOUT_MINIMUM_MAX = 10_000_000;

export function parsePayoutSchedule(input: unknown): PayoutSchedule | null {
  const v = (input ?? {}) as Record<string, unknown>;
  const day = Number(v.day);
  const minimum = Number(v.minimum);
  if (!Number.isInteger(day) || day < 1 || day > 28) return null;
  if (!Number.isInteger(minimum) || minimum < 0 || minimum > PAYOUT_MINIMUM_MAX) return null;
  return { day, minimum };
}

/** "YYYY-MM" of a date in Vietnam time. */
export const monthKey = (date: Date, tz = PAYOUT_TZ) => dateKeyInZone(date, tz).slice(0, 7);

export function shiftMonth(key: string, by: number): string {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** "11/2026" */
export const monthLabel = (key: string) => `${key.slice(5)}/${key.slice(0, 4)}`;

/** The day the given month's earnings are paid, as "DD/MM/YYYY". */
export function payoutDateLabel(period: string, day: number): string {
  const next = shiftMonth(period, 1);
  return `${String(day).padStart(2, '0')}/${monthLabel(next)}`;
}

type Payout = { amount: number; period?: string | null };

export type PeriodDue<R extends EarningRow = EarningRow> = {
  period: string;
  /** Unpaid sessions and sales that took place by the end of the month: what this payout settles. */
  items: R[];
  /** Their total (creator's share). */
  itemsTotal: number;
  /** Of that, what was earned in the month itself. */
  earnedInMonth: number;
  /** Money paid earlier without being tied to items (one-off payouts), taken off this one. */
  credit: number;
  /** To transfer: itemsTotal − credit, never below zero. */
  amount: number;
  /** A monthly payout for this month was already recorded. */
  paid: boolean;
};

/**
 * One creator's payout for `period`: every earned, still unpaid item up to the end of that month (older
 * months that rolled over included), minus money already paid that no item accounts for.
 */
export function periodDue<R extends EarningRow>(rows: R[], payouts: Payout[], period: string, now: Date, tz = PAYOUT_TZ): PeriodDue<R> {
  const items: R[] = [];
  let itemsTotal = 0, earnedInMonth = 0, settled = 0;
  for (const r of rows) {
    if (r.payoutId) { settled += hostShare(r); continue; }
    if (earningState(r, now) !== 'earned') continue;
    const key = monthKey(r.endAt, tz);
    if (key > period) continue;
    items.push(r);
    itemsTotal += hostShare(r);
    if (key === period) earnedInMonth += hostShare(r);
  }
  const credit = Math.max(0, payouts.reduce((n, p) => n + p.amount, 0) - settled);
  return { period, items, itemsTotal, earnedInMonth, credit, amount: Math.max(0, itemsTotal - credit), paid: payouts.some(p => p.period === period) };
}

/** The month whose payout is due now: last month (it has closed). */
export const closedPeriod = (now: Date, tz = PAYOUT_TZ) => shiftMonth(monthKey(now, tz), -1);

export type PayoutPlan = {
  /** Month the next payout covers, its date and expected amount. */
  next: { period: string; date: string; amount: number; belowMinimum: boolean; overdue: boolean };
  /** Earned so far this month (paid next month). */
  accruing: number;
  schedule: PayoutSchedule;
};

/** What a creator can expect: the next monthly payout and what this month has earned so far. */
export function payoutPlan(rows: EarningRow[], payouts: Payout[], now: Date, schedule: PayoutSchedule, tz = PAYOUT_TZ): PayoutPlan {
  const current = monthKey(now, tz);
  const closed = shiftMonth(current, -1);
  const last = periodDue(rows, payouts, closed, now, tz);
  const thisMonth = periodDue(rows, payouts, current, now, tz);
  const today = Number(dateKeyInZone(now, tz).slice(8, 10));
  // Last month still to be paid: that is the next payout, this month or late.
  const pending = !last.paid && last.items.length > 0 && last.amount >= schedule.minimum && last.amount > 0;
  const next = pending
    ? { period: closed, date: payoutDateLabel(closed, schedule.day), amount: last.amount, belowMinimum: false, overdue: today > schedule.day }
    : { period: current, date: payoutDateLabel(current, schedule.day), amount: thisMonth.amount, belowMinimum: thisMonth.amount < schedule.minimum, overdue: false };
  return { next, accruing: thisMonth.earnedInMonth, schedule };
}
