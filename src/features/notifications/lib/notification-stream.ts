'use client';

import type { Notification } from '@prisma/client';

/**
 * One notification SSE connection per browser and account, shared by every tab and every subscriber.
 *
 * Browsers cap HTTP/1.1 connections at 6 per origin. A long-lived EventSource per tab
 * (plus a second one on /notifications) quickly exhausts that pool and every other
 * request — pages, JS, server actions — queues behind it. Instead, one tab wins a
 * Web Lock, holds the only EventSource and relays events to the others over a
 * BroadcastChannel. When that tab closes, its lock is released and another tab takes over.
 *
 * The lock and the channel are per account. An open connection keeps the account it was opened with, even after
 * signing out: a tab left open as one member must never relay that member's notifications to tabs now signed in as
 * someone else. Every event also carries its account, and one for another account is dropped.
 */

type StreamEvent =
  | { type: 'init'; userId: string | null; unreadCount: number }
  | { type: 'notification'; notification: Notification };

type Listener = (event: StreamEvent) => void;
type Stream = { listeners: Set<Listener>; stop: () => void };

const streams = new Map<string, Stream>();

/** Whose event this is: the notification's owner, or the account the connection was opened with. */
const ownerOf = (event: StreamEvent) => (event.type === 'init' ? event.userId : event.notification.userId);

function openEventSource(userId: string, onEvent: (event: StreamEvent) => void) {
  const es = new EventSource('/api/notifications/stream');
  es.addEventListener('init', e => {
    const data = JSON.parse((e as MessageEvent).data) as { unreadCount: number; userId?: string };
    // Opened with another account's cookie (signed in elsewhere meanwhile): not this account's stream.
    if (data.userId && data.userId !== userId) { es.close(); return; }
    onEvent({ type: 'init', userId: data.userId ?? userId, unreadCount: data.unreadCount });
  });
  es.addEventListener('notification', e => {
    onEvent({ type: 'notification', notification: JSON.parse((e as MessageEvent).data) as Notification });
  });
  return () => es.close();
}

function start(userId: string, listeners: Set<Listener>): () => void {
  const emit = (event: StreamEvent) => {
    if (ownerOf(event) !== userId) return;
    listeners.forEach(listener => listener(event));
  };
  const canShare = typeof BroadcastChannel !== 'undefined' && typeof navigator !== 'undefined' && 'locks' in navigator;
  if (!canShare) {
    // Old browsers: fall back to one connection per tab (still shared by subscribers in this tab).
    return openEventSource(userId, emit);
  }

  const channel = new BroadcastChannel(`lenote-notifications:${userId}`);
  channel.onmessage = e => emit(e.data as StreamEvent);

  let release: (() => void) | null = null;
  let cancelled = false;
  const abort = new AbortController();

  navigator.locks.request(`lenote-notifications-sse:${userId}`, { signal: abort.signal }, () => {
    if (cancelled) return;
    // This tab is the leader for this account: hold the lock (and the connection) until stopped.
    return new Promise<void>(resolve => {
      const close = openEventSource(userId, event => {
        if (ownerOf(event) !== userId) return;
        emit(event);
        channel.postMessage(event);
      });
      release = () => { close(); resolve(); };
    });
  }).catch(() => { /* aborted before acquiring: nothing to clean up */ });

  return () => {
    cancelled = true;
    abort.abort();
    release?.();
    channel.close();
  };
}

/** Subscribe to one account's notification events. Returns an unsubscribe function. */
export function subscribeNotifications(userId: string, listener: Listener) {
  let stream = streams.get(userId);
  if (!stream) {
    const listeners = new Set<Listener>();
    stream = { listeners, stop: start(userId, listeners) };
    streams.set(userId, stream);
  }
  stream.listeners.add(listener);
  return () => {
    const s = streams.get(userId);
    if (!s) return;
    s.listeners.delete(listener);
    if (s.listeners.size === 0) { s.stop(); streams.delete(userId); }
  };
}
