import 'server-only';

import { db } from '@/lib/db';
import { createNotificationAction } from '@/lib/notifications';
import { earningState } from '../lib/earnings';
import { closedPeriod, monthLabel, PAYOUT_TZ, periodDue } from '../lib/payouts';
import { dateKeyInZone } from '../lib/slots';
import { getPayoutSchedule } from './core';

const REMINDED_KEY = 'payout_reminded';

/**
 * On payout day (or the first run after it), tells every admin how many creators are due for last
 * month and how much in total. Once per month; safe to call every hour.
 */
export async function remindMonthlyPayouts(now = new Date()): Promise<{ period: string; hosts: number; total: number } | null> {
  const schedule = await getPayoutSchedule();
  if (Number(dateKeyInZone(now, PAYOUT_TZ).slice(8, 10)) < schedule.day) return null;
  const period = closedPeriod(now);
  const done = await db.siteConfig.findUnique({ where: { key: REMINDED_KEY } });
  if ((done?.value as { period?: string } | null)?.period === period) return null;

  const [sessions, items, payouts] = await Promise.all([
    db.consultation.findMany({
      where: { price: { gt: 0 }, paidAt: { not: null } },
      select: { hostId: true, price: true, platformFee: true, status: true, endAt: true, paidAt: true, refundedAt: true, payoutId: true },
    }),
    db.orderItem.findMany({
      where: { price: { gt: 0 }, order: { status: { in: ['PAID', 'REFUNDED'] }, paidAt: { not: null } } },
      select: { sellerId: true, price: true, platformFee: true, payoutId: true, order: { select: { status: true, paidAt: true, refundedAt: true } } },
    }),
    db.consultationPayout.findMany({ select: { hostId: true, amount: true, period: true } }),
  ]);
  const rows = [
    ...sessions,
    ...items.map(i => ({ hostId: i.sellerId, price: i.price, platformFee: i.platformFee, status: i.order.status === 'PAID' ? 'CONFIRMED' : 'CANCELLED', endAt: i.order.paidAt!, paidAt: i.order.paidAt, refundedAt: i.order.refundedAt, payoutId: i.payoutId })),
  ];

  let hosts = 0, total = 0;
  for (const hostId of new Set(rows.filter(r => !r.payoutId && earningState(r, now) === 'earned').map(r => r.hostId))) {
    const due = periodDue(rows.filter(r => r.hostId === hostId), payouts.filter(p => p.hostId === hostId), period, now);
    if (!due.paid && due.items.length > 0 && due.amount >= schedule.minimum) { hosts++; total += due.amount; }
  }

  await db.siteConfig.upsert({ where: { key: REMINDED_KEY }, update: { value: { period } }, create: { key: REMINDED_KEY, value: { period } } });
  if (hosts === 0) return { period, hosts, total };
  const admins = await db.user.findMany({ where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true } });
  const amount = total.toLocaleString('vi-VN');
  await Promise.all(admins.map(a => createNotificationAction(a.id, 'SYSTEM', `Đến kỳ trả thu nhập tháng ${monthLabel(period)}`, {
    message: `${hosts} tác giả, tổng ${amount}đ`,
    link: '/admin/payments?queue=earnings',
  })));
  return { period, hosts, total };
}
