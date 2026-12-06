import 'server-only';

import { EventEmitter } from 'node:events';

/*
 * Brain activity as it happens, for the admin's live map (Studio → Brain → Bản đồ).
 * store.ts calls emitBrain() after each write succeeds, whatever wrote it (API, MCP, the Brain pages);
 * the admin stream (/api/admin/brain/stream) listens. Names and counts only, never record data or log text.
 *
 * In-process, like the notification stream (src/lib/sse.ts): with several app processes, an admin sees the
 * activity handled by the process their stream is connected to.
 */

export type BrainLiveEvent =
  | { type: 'project'; userId: string; project: { id: string; name: string; status: string | null } }
  | { type: 'records'; userId: string; projectId: string; session: string | null; count: number; kinds: string[] }
  | { type: 'logs'; userId: string; projectId: string; session: string | null; count: number; errors: number; warns: number; sources: string[] }
  | { type: 'files'; userId: string; projectId: string; session: string | null; count: number }
  | { type: 'memory'; userId: string; created: boolean; memory: { id: string; projectId: string | null; title: string; kind: string | null; pinned: boolean; tags: string[] } }
  | { type: 'link'; userId: string; from: string; to: string; relation: string }
  | { type: 'remove'; userId: string; what: 'project' | 'session' | 'memory'; id: string; projectId?: string };

const g = globalThis as typeof globalThis & { _brainLive?: EventEmitter };
const bus = g._brainLive ?? (g._brainLive = new EventEmitter().setMaxListeners(0));

/** Tell listeners; never throws, never slows the write down. */
export function emitBrain(e: BrainLiveEvent) {
  if (bus.listenerCount('event') === 0) return;
  try { bus.emit('event', e); } catch { /* a listener failed: not the writer's problem */ }
}

/** Listen; returns the function that stops listening. */
export function onBrain(fn: (e: BrainLiveEvent) => void) {
  bus.on('event', fn);
  return () => { bus.off('event', fn); };
}
