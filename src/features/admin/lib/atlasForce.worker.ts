/// <reference lib="webworker" />
import { ForceSim, type ForceParams } from './forceSim';

/*
 * Runs ForceSim off the main thread. Messages in:
 *   init { x, y, edges, params }  · add { x, y, edges } (new nodes at the end, new links) · params { params }
 *   · active { active } · drag { i, x, y } · release · reheat · ack
 * Messages out:
 *   tick { pos (x0, y0, x1, y1…), alpha, tps }  — one at a time: the next is sent only after the page acks
 *   the last one (it has drawn it), so a slow tab never builds a queue; the simulation keeps stepping meanwhile.
 *   sleep — the graph has settled; nothing runs until something wakes it.
 */

type In =
  | { type: 'init'; x: Float32Array; y: Float32Array; edges: Int32Array; params: ForceParams }
  | { type: 'add'; x: Float32Array; y: Float32Array; edges: Int32Array }
  | { type: 'params'; params: ForceParams }
  | { type: 'active'; active: Uint8Array; heat?: number }
  | { type: 'drag'; i: number; x: number; y: number }
  | { type: 'release' } | { type: 'reheat' } | { type: 'ack' };

const ctx = self as unknown as DedicatedWorkerGlobalScope;
let sim: ForceSim | null = null;
let edges: Int32Array<ArrayBufferLike> = new Int32Array(0);
let waiting = false, dirty = false, running = false;
let ticks = 0, since = performance.now(), tps = 0;

function send() {
  if (!sim) return;
  const pos = new Float32Array(sim.n * 2);
  for (let i = 0; i < sim.n; i++) { pos[2 * i] = sim.x[i]; pos[2 * i + 1] = sim.y[i]; }
  waiting = true; dirty = false;
  ctx.postMessage({ type: 'tick', pos, alpha: sim.alpha, tps }, [pos.buffer]);
}

function loop() {
  if (!sim) { running = false; return; }
  // Step for at most ~12 ms, then yield so messages (drag, ack) get through.
  const end = performance.now() + 12;
  let moved = false;
  do { if (sim.tick()) { moved = true; ticks++; } else break; } while (performance.now() < end);
  const now = performance.now();
  if (now - since >= 1000) { tps = Math.round((ticks * 1000) / (now - since)); ticks = 0; since = now; }
  if (moved) dirty = true;
  if (dirty && !waiting) send();
  if (sim.asleep && !dirty) { running = false; tps = 0; ctx.postMessage({ type: 'sleep' }); return; }
  setTimeout(loop, 0);
}

function wake() { if (!running) { running = true; since = performance.now(); ticks = 0; setTimeout(loop, 0); } }

ctx.onmessage = (e: MessageEvent<In>) => {
  const m = e.data;
  switch (m.type) {
    case 'init': edges = m.edges; sim = new ForceSim(m.x, m.y, edges, m.params); wake(); break;
    case 'add': {
      // Grow the arrays: nodes keep where they are and how fast they move; new ones join from where the page put them.
      if (!sim) break;
      const old = sim, n = old.n + m.x.length;
      const x = new Float32Array(n), y = new Float32Array(n);
      x.set(old.x); y.set(old.y); x.set(m.x, old.n); y.set(m.y, old.n);
      const all = new Int32Array(edges.length + m.edges.length);
      all.set(edges); all.set(m.edges, edges.length); edges = all;
      sim = new ForceSim(x, y, edges, old.params);
      sim.vx.set(old.vx); sim.vy.set(old.vy);
      const active = new Uint8Array(n).fill(1); active.set(old.active);
      sim.setActive(active);
      sim.alpha = Math.max(old.alpha, 0.12);
      wake();
      break;
    }
    case 'params': if (sim) { sim.params = { ...m.params }; sim.reheat(0.5); wake(); } break;
    case 'active': if (sim) { sim.setActive(m.active); sim.reheat(m.heat ?? 0.5); wake(); } break;
    case 'drag': if (sim) { sim.drag(m.i, m.x, m.y); wake(); } break;
    case 'release': sim?.release(); break;
    case 'reheat': if (sim) { sim.reheat(1); wake(); } break;
    case 'ack': waiting = false; if (dirty) send(); break;
  }
};
