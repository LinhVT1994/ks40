'use server';

import { auth } from '@/auth';
import { db } from '@/lib/db';
import type { NotificationType, Prisma } from '@prisma/client';
import { pushToUser, broadcastToAll } from '@/lib/sse';

async function requireAdmin() {
  const session = await auth();
  if (!session?.user || (session.user as any).role !== 'ADMIN') throw new Error('Unauthorized');
  return session.user.id;
}

export async function getAdminNotificationsAction({
  page = 1,
  limit = 30,
  type,
  read,
  q,
}: {
  page?: number;
  limit?: number;
  type?: string;
  read?: string;
  q?: string;
} = {}) {
  await requireAdmin();

  const where = {
    ...(type && type !== 'all' ? { type: type as NotificationType } : {}),
    ...(read === 'true' ? { read: true } : read === 'false' ? { read: false } : {}),
    ...(q?.trim()
      ? {
          OR: [
            { title: { contains: q.trim(), mode: 'insensitive' as const } },
            { user: { name: { contains: q.trim(), mode: 'insensitive' as const } } },
          ],
        }
      : {}),
  };

  const [notifications, total] = await Promise.all([
    db.notification.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      include: { user: { select: { id: true, name: true, email: true, image: true } } },
    }),
    db.notification.count({ where }),
  ]);

  return { notifications, total, pages: Math.ceil(total / limit), page };
}

export async function getNotificationStatsAction() {
  await requireAdmin();

  const [total, unread, byType] = await Promise.all([
    db.notification.count(),
    db.notification.count({ where: { read: false } }),
    db.notification.groupBy({ by: ['type'], _count: { _all: true } }),
  ]);

  return { total, unread, byType };
}

export async function sendNotificationAction({
  userId,
  userIds,
  broadcast,
  type,
  title,
  message,
  link,
}: {
  userId?: string;
  userIds?: string[];
  broadcast?: boolean;
  type: NotificationType;
  title: string;
  message?: string;
  link?: string;
}) {
  const adminId = await requireAdmin();

  // Support both single userId and multiple userIds
  const targets = broadcast
    ? (await db.user.findMany({ select: { id: true } })).map(u => u.id)
    : [...new Set(userIds?.length ? userIds : userId ? [userId] : [])];
  if (!targets.length) throw new Error('userId or userIds is required');

  // Together with its history: one is never there without the other.
  const sent = await db.$transaction(async tx => {
    const campaign = await tx.notificationCampaign.create({ data: { type, title, message, link, everyone: !!broadcast, sentById: adminId }, select: { id: true } });
    const rows = await tx.notification.createManyAndReturn({ data: targets.map(uid => ({ userId: uid, type, title, message, link })) });
    await tx.notificationDelivery.createMany({ data: rows.map(n => ({ campaignId: campaign.id, userId: n.userId, notificationId: n.id })) });
    return rows;
  }, { timeout: 30_000 });

  if (broadcast) broadcastToAll('notification', { type, title, message: message ?? null, link: link ?? null, read: false, createdAt: new Date() });
  else for (const n of sent) pushToUser(n.userId, 'notification', n);
  return { sent: sent.length };
}

/** Deletes them, and leaves in the history whether each had been read. */
async function removeNotifications(where: Prisma.NotificationWhereInput) {
  const [, { count }] = await db.$transaction([
    db.notificationDelivery.updateMany({ where: { notification: { is: { ...where, read: true } } }, data: { readBefore: true } }),
    db.notification.deleteMany({ where }),
  ]);
  return count;
}

export async function deleteNotificationAction(id: string) {
  await requireAdmin();
  await removeNotifications({ id: String(id) });
}

export async function deleteReadNotificationsAction() {
  await requireAdmin();
  return { deleted: await removeNotifications({ read: true }) };
}
