/**
 * Host earnings from paid consultations. Pure functions — safe on server and client.
 *
 * A paid session is earned once it has taken place (CONFIRMED and ended). The host's share is
 * price − platformFee (both snapshotted at booking). Their balance is what they earned minus payouts.
 */
import { dateKeyInZone } from './slots';

export type EarningRow = {
  price: number;
  platformFee: number;
  status: string;
  endAt: Date;
  paidAt: Date | null;
  refundedAt: Date | null;
  /** The payout that settled it, once paid to the creator. */
  payoutId?: string | null;
};

/**
 * earned: took place, counts toward the balance · upcoming: paid, not held yet · refund: paid but won't
 * take place (declined, cancelled, or never answered before its time) · none: free or unpaid.
 */
export type EarningState = 'earned' | 'upcoming' | 'refund' | 'none';

export function earningState(r: EarningRow, now: Date): EarningState {
  if (r.price <= 0 || !r.paidAt) return 'none';
  if (r.refundedAt || r.status === 'DECLINED' || r.status === 'CANCELLED') return 'refund';
  const ended = r.endAt.getTime() <= now.getTime();
  if (r.status === 'CONFIRMED') return ended ? 'earned' : 'upcoming';
  // PENDING: still waiting for the host, or the time passed without an answer.
  return ended ? 'refund' : 'upcoming';
}

export const hostShare = (r: Pick<EarningRow, 'price' | 'platformFee'>) => r.price - r.platformFee;

export type EarningsSummary = {
  /** Host share of sessions that took place. */
  earned: number;
  /** Price and platform fee of those sessions. */
  gross: number;
  fees: number;
  /** Host share of paid sessions still to come. */
  upcoming: number;
  paidOut: number;
  /** earned − paidOut: what the platform still owes the host. */
  balance: number;
  sessions: number;
};

export function summarizeEarnings(rows: EarningRow[], payouts: { amount: number }[], now: Date): EarningsSummary {
  const s = { earned: 0, gross: 0, fees: 0, upcoming: 0, paidOut: 0, balance: 0, sessions: 0 };
  for (const r of rows) {
    const state = earningState(r, now);
    if (state === 'earned') { s.earned += hostShare(r); s.gross += r.price; s.fees += r.platformFee; s.sessions++; }
    else if (state === 'upcoming') s.upcoming += hostShare(r);
  }
  s.paidOut = payouts.reduce((n, p) => n + p.amount, 0);
  s.balance = s.earned - s.paidOut;
  return s;
}

export type MonthEarnings = { month: string; earned: number; fees: number; sessions: number };

/** Earned sessions per calendar month (by end time in `tz`), oldest first, the last `months` months including the current one. */
export function monthlyEarnings(rows: EarningRow[], now: Date, tz: string, months = 6): MonthEarnings[] {
  const current = dateKeyInZone(now, tz).slice(0, 7);
  const [y, m] = current.split('-').map(Number);
  const keys = Array.from({ length: months }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (months - 1 - i), 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  });
  const byMonth = new Map(keys.map(k => [k, { month: k, earned: 0, fees: 0, sessions: 0 }]));
  for (const r of rows) {
    if (earningState(r, now) !== 'earned') continue;
    const bucket = byMonth.get(dateKeyInZone(r.endAt, tz).slice(0, 7));
    if (!bucket) continue;
    bucket.earned += hostShare(r);
    bucket.fees += r.platformFee;
    bucket.sessions++;
  }
  return keys.map(k => byMonth.get(k)!);
}
