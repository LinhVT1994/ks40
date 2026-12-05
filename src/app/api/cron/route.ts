import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { sendDueDigests } from '@/features/notifications/server/digest';
import { remindMonthlyPayouts } from '@/features/consultations/server/payout-reminder';
import { pruneOldLogs } from '@/features/brain/server/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const authorized = (req: Request) => {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(req.headers.get('authorization') ?? '');
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
};

/**
 * Scheduled jobs, each safe to run often: email digests that are due, the monthly payout reminder
 * for admins, and deleting Brain log lines past their retention. Call it hourly from a scheduler with `Authorization: Bearer $CRON_SECRET`.
 * Without CRON_SECRET set, the endpoint stays closed.
 */
export async function POST(req: Request) {
  if (!authorized(req)) return new NextResponse(null, { status: 404 });
  const [digests, payouts, brainLogs] = await Promise.allSettled([sendDueDigests(), remindMonthlyPayouts(), pruneOldLogs()]);
  const out = (r: PromiseSettledResult<unknown>) => (r.status === 'fulfilled' ? r.value : { error: String(r.reason) });
  return NextResponse.json({ digests: out(digests), payouts: out(payouts), brainLogs: out(brainLogs) });
}
