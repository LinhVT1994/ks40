'use server';

import type { NotificationType, Prisma } from '@prisma/client';
import { auth } from '@/auth';
import { db } from '@/lib/db';

const CAMPAIGNS = 20, PEOPLE = 50;

export type SentRow = {
  id: string; type: NotificationType; title: string; message: string | null; link: string | null;
  everyone: boolean; createdAt: Date; sentBy: string | null; total: number; read: number;
};
export type ReadFilter = 'all' | 'read' | 'unread';
export type ReaderRow = { id: string; name: string; email: string; read: boolean };

async function requireAdmin() {
  const user = (await auth())?.user as { id?: string; role?: string } | undefined;
  if (!user?.id || user.role !== 'ADMIN') throw new Error('Unauthorized');
}

const READ: Prisma.NotificationDeliveryWhereInput = { OR: [{ readBefore: true }, { notification: { is: { read: true } } }] };
const pageNo = (page: number) => Math.max(1, Math.floor(Number(page)) || 1);

export async function listSentAction(page = 1): Promise<{ rows: SentRow[]; total: number; pages: number }> {
  await requireAdmin();
  const [found, total] = await Promise.all([
    db.notificationCampaign.findMany({
      orderBy: { createdAt: 'desc' }, skip: (pageNo(page) - 1) * CAMPAIGNS, take: CAMPAIGNS,
      select: { id: true, type: true, title: true, message: true, link: true, everyone: true, createdAt: true, sentBy: { select: { name: true } }, _count: { select: { deliveries: true } } },
    }),
    db.notificationCampaign.count(),
  ]);
  const read = await db.notificationDelivery.groupBy({ by: ['campaignId'], where: { campaignId: { in: found.map(c => c.id) }, ...READ }, _count: { _all: true } });
  return {
    rows: found.map(({ sentBy, _count, ...c }) => ({ ...c, sentBy: sentBy?.name ?? null, total: _count.deliveries, read: read.find(r => r.campaignId === c.id)?._count._all ?? 0 })),
    total, pages: Math.max(1, Math.ceil(total / CAMPAIGNS)),
  };
}

export async function listReadersAction(campaignId: string, filter: ReadFilter, page = 1): Promise<{ rows: ReaderRow[]; total: number; pages: number }> {
  await requireAdmin();
  const where: Prisma.NotificationDeliveryWhereInput = { campaignId: String(campaignId), ...(filter === 'read' ? READ : filter === 'unread' ? { NOT: READ } : {}) };
  const [found, total] = await Promise.all([
    db.notificationDelivery.findMany({
      where, orderBy: [{ user: { name: 'asc' } }, { id: 'asc' }], skip: (pageNo(page) - 1) * PEOPLE, take: PEOPLE,
      select: { id: true, readBefore: true, notification: { select: { read: true } }, user: { select: { name: true, email: true } } },
    }),
    db.notificationDelivery.count({ where }),
  ]);
  return {
    rows: found.map(d => ({ id: d.id, ...d.user, read: d.readBefore || !!d.notification?.read })),
    total, pages: Math.max(1, Math.ceil(total / PEOPLE)),
  };
}
