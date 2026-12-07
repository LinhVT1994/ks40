import { afterEach, expect, it, vi } from 'vitest';

/** A fake EventSource: the test plays the server. */
class FakeES {
  static last: FakeES;
  handlers: Record<string, (e: { data: string }) => void> = {};
  closed = false;
  constructor(public url: string) { FakeES.last = this; }
  addEventListener(type: string, fn: (e: { data: string }) => void) { this.handlers[type] = fn; }
  close() { this.closed = true; }
  send(type: string, data: unknown) { this.handlers[type]?.({ data: JSON.stringify(data) }); }
}

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

async function load() {
  // No Web Locks / BroadcastChannel: one connection per tab, the same filtering applies.
  vi.stubGlobal('EventSource', FakeES);
  vi.stubGlobal('navigator', {});
  return import('@/features/notifications/lib/notification-stream');
}

it("never hands one account's notifications to another", async () => {
  const { subscribeNotifications } = await load();
  const got: unknown[] = [];
  const stop = subscribeNotifications('admin', e => got.push(e));
  FakeES.last.send('notification', { id: 'n1', userId: 'linh' });
  FakeES.last.send('notification', { id: 'n2', userId: 'admin' });
  expect(got).toEqual([{ type: 'notification', notification: { id: 'n2', userId: 'admin' } }]);
  stop();
  expect(FakeES.last.closed).toBe(true);
});

it('drops a connection opened as someone else (signed out and in again meanwhile)', async () => {
  const { subscribeNotifications } = await load();
  const got: unknown[] = [];
  subscribeNotifications('admin', e => got.push(e));
  FakeES.last.send('init', { userId: 'linh', unreadCount: 7 });
  expect(got).toEqual([]);
  expect(FakeES.last.closed).toBe(true);
});

it('gives each account its own stream', async () => {
  const { subscribeNotifications } = await load();
  subscribeNotifications('linh', () => {});
  const first = FakeES.last;
  subscribeNotifications('admin', () => {});
  expect(FakeES.last).not.toBe(first);
});
