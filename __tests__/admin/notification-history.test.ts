import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/auth', () => ({ auth: vi.fn() }));
vi.mock('@/lib/sse', () => ({ pushToUser: vi.fn(), broadcastToAll: vi.fn() }));
vi.mock('@/lib/db', () => {
  const db = {
    user: { findMany: vi.fn() }, notification: { createManyAndReturn: vi.fn(), deleteMany: vi.fn() },
    notificationCampaign: { create: vi.fn(), findMany: vi.fn() }, notificationDelivery: { createMany: vi.fn(), updateMany: vi.fn(), findMany: vi.fn() },
    $transaction: vi.fn(async (x: unknown) => (typeof x === 'function' ? x(db) : Promise.all(x as Promise<unknown>[]))),
  };
  return { db };
});

import { auth } from '@/auth';
import { db } from '@/lib/db';
import { broadcastToAll, pushToUser } from '@/lib/sse';
import { deleteReadNotificationsAction, sendNotificationAction } from '@/features/admin/actions/notifications';
import { listReadersAction, listSentAction } from '@/features/admin/actions/notification-history';

type Fn = ReturnType<typeof vi.fn>;
const d = db as unknown as Record<'user' | 'notification' | 'notificationCampaign' | 'notificationDelivery', Record<string, Fn>>;
const as = (role: string) => (auth as unknown as Fn).mockResolvedValue({ user: { id: 'me', role } });

beforeEach(() => {
  vi.clearAllMocks();
  d.user.findMany.mockResolvedValue([{ id: 'a' }, { id: 'b' }]);
  d.notificationCampaign.create.mockResolvedValue({ id: 'c1' });
  d.notification.createManyAndReturn.mockImplementation(async ({ data }: { data: { userId: string }[] }) => data.map(n => ({ ...n, id: `n-${n.userId}` })));
  as('ADMIN');
});

describe('notification history', () => {
  it('keeps what was sent, and to whom', async () => {
    expect(await sendNotificationAction({ broadcast: true, type: 'SYSTEM', title: 'Tin' })).toEqual({ sent: 2 });
    expect(d.notificationCampaign.create.mock.calls[0][0].data).toMatchObject({ type: 'SYSTEM', title: 'Tin', everyone: true, sentById: 'me' });
    expect(d.notificationDelivery.createMany.mock.calls[0][0].data).toEqual([{ campaignId: 'c1', userId: 'a', notificationId: 'n-a' }, { campaignId: 'c1', userId: 'b', notificationId: 'n-b' }]);
    expect(broadcastToAll).toHaveBeenCalledTimes(1);
  });

  it('sends once to a person chosen twice', async () => {
    expect(await sendNotificationAction({ userIds: ['a', 'a'], type: 'SYSTEM', title: 'Tin' })).toEqual({ sent: 1 });
    expect(d.notificationCampaign.create.mock.calls[0][0].data.everyone).toBe(false);
    expect((pushToUser as unknown as Fn).mock.calls.map(c => [c[0], c[2].id])).toEqual([['a', 'n-a']]);
  });

  it('notes who had read before deleting', async () => {
    d.notification.deleteMany.mockResolvedValue({ count: 3 });
    expect(await deleteReadNotificationsAction()).toEqual({ deleted: 3 });
    expect(d.notificationDelivery.updateMany).toHaveBeenCalledWith({ where: { notification: { is: { read: true } } }, data: { readBefore: true } });
    expect(d.notificationDelivery.updateMany.mock.invocationCallOrder[0]).toBeLessThan(d.notification.deleteMany.mock.invocationCallOrder[0]);
  });

  it('is for admins', async () => {
    as('MEMBER');
    for (const run of [() => listSentAction(), () => listReadersAction('c1', 'all'), () => sendNotificationAction({ broadcast: true, type: 'SYSTEM', title: 'x' })])
      await expect(run()).rejects.toThrow('Unauthorized');
  });
});
