import type Graph from 'graphology';
import type { Attributes } from 'graphology-types';
import type Sigma from 'sigma';

/*
 * The atlas's motion, on a canvas sigma puts between its edges and its nodes:
 *  - intro: nodes grow in, users first, then their projects, then the rest;
 *  - born / dying: a node added by a live event grows in from its parent, a removed one shrinks away;
 *  - ripples: rings spreading from a node where something just happened (colour = what happened);
 *  - signals: glowing dots running along links, e.g. session → project → user when records arrive;
 *  - glows: a soft halo on recently active nodes, fading over a few seconds.
 * The frame loop runs only while something moves, and pauses while the tab is hidden.
 * Node sizes go through scale(), which the map's node reducer reads.
 */

type Ripple = { i: number; t0: number; color: string; dur: number };
type Signal = { a: number; b: number; t0: number; dur: number; color: string };

const GROW_MS = 650;
const RIPPLE_MS = 1400;
const SIGNAL_MS = 650;
const GLOW_MS = 7000;
const MAX = 400;

const easeOutBack = (t: number) => { const c = 1.7; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; };
const easeOut = (t: number) => 1 - (1 - t) ** 3;

export type Motion = ReturnType<typeof createMotion>;

export function createMotion<N extends { x: number; y: number }, E extends Attributes>(opts: {
  sigma: Sigma<N, E>;
  graph: Graph<N, E>;
  /** Intro delay of node i in ms, or null for no intro. */
  introDelay: ((i: number) => number) | null;
  introMs: number;
  /** Colour of a signal's bright core: white on a dark canvas, near-black on a light one. */
  dot?: () => string;
}) {
  const { sigma, graph } = opts;
  const canvas = sigma.createCanvas('atlas-motion', { afterLayer: 'edges' });
  canvas.style.pointerEvents = 'none';
  const ctx = canvas.getContext('2d')!;
  let enabled = true;
  let ripples: Ripple[] = [], signals: Signal[] = [];
  const glows = new Map<number, { t0: number; color: string }>();
  const born = new Map<number, number>();
  const dying = new Map<number, { t0: number; done: () => void }>();
  let introStart = opts.introDelay ? performance.now() : -Infinity;
  let raf = 0, killed = false;

  const key = (i: number) => String(i);
  const vp = (i: number) => {
    const k = key(i);
    if (!graph.hasNode(k)) return null;
    return sigma.graphToViewport(graph.getNodeAttributes(k));
  };
  const radius = (i: number) => sigma.scaleSize(sigma.getNodeDisplayData(key(i))?.size ?? 0);

  /** How big node i is drawn right now (0 = not yet / no longer), for the node reducer. */
  function scale(i: number, now = performance.now()) {
    const d = dying.get(i);
    if (d) return Math.max(0, 1 - easeOut(Math.min(1, (now - d.t0) / 500)));
    const b = born.get(i);
    if (b !== undefined) { const t = (now - b) / GROW_MS; return t <= 0 ? 0 : t >= 1 ? 1 : easeOutBack(t); }
    if (opts.introDelay && now - introStart < opts.introMs) {
      const t = (now - introStart - opts.introDelay(i)) / GROW_MS;
      return t <= 0 ? 0 : t >= 1 ? 1 : easeOutBack(t);
    }
    return 1;
  }

  const sizing = (now: number) => born.size > 0 || dying.size > 0 || (opts.introDelay !== null && now - introStart < opts.introMs + GROW_MS);
  const busy = (now: number) => ripples.length > 0 || signals.length > 0 || glows.size > 0 || sizing(now);

  function frame() {
    raf = 0;
    if (killed) return;
    const now = performance.now();
    // Finish what is over.
    for (const [i, t0] of born) if (now - t0 > GROW_MS) born.delete(i);
    for (const [i, d] of dying) if (now - d.t0 > 520) { dying.delete(i); d.done(); }
    ripples = ripples.filter(r => now - r.t0 < r.dur);
    signals = signals.filter(s => now - s.t0 < s.dur);
    for (const [i, g] of glows) if (now - g.t0 > GLOW_MS) glows.delete(i);

    const dpr = window.devicePixelRatio || 1;
    const { width: w, height: h } = sigma.getDimensions();
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    if (enabled) {
      // Halos.
      for (const [i, g] of glows) {
        const p = vp(i);
        if (!p) continue;
        const a = 1 - (now - g.t0) / GLOW_MS, r = radius(i) * 2.6 + 10;
        const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
        grad.addColorStop(0, withAlpha(g.color, 0.45 * a));
        grad.addColorStop(1, withAlpha(g.color, 0));
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
      }
      // Ripples.
      ctx.lineWidth = 2;
      for (const r of ripples) {
        const p = vp(r.i);
        if (!p) continue;
        const t = Math.max(0, (now - r.t0) / r.dur);
        if (t <= 0) continue;
        ctx.strokeStyle = withAlpha(r.color, 0.9 * (1 - t));
        ctx.beginPath(); ctx.arc(p.x, p.y, radius(r.i) + 4 + easeOut(t) * 46, 0, Math.PI * 2); ctx.stroke();
      }
      // Signals.
      for (const s of signals) {
        const t = (now - s.t0) / s.dur;
        if (t < 0) continue;
        const a = vp(s.a), b = vp(s.b);
        if (!a || !b) continue;
        const k = easeOut(t), x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k;
        // A short bright trail behind the dot.
        const k0 = easeOut(Math.max(0, t - 0.18)), x0 = a.x + (b.x - a.x) * k0, y0 = a.y + (b.y - a.y) * k0;
        const trail = ctx.createLinearGradient(x0, y0, x, y);
        trail.addColorStop(0, withAlpha(s.color, 0)); trail.addColorStop(1, withAlpha(s.color, 0.9));
        ctx.strokeStyle = trail; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x, y); ctx.stroke();
        ctx.shadowColor = s.color; ctx.shadowBlur = 12; ctx.fillStyle = opts.dot?.() ?? '#fff';
        ctx.beginPath(); ctx.arc(x, y, 2.6, 0, Math.PI * 2); ctx.fill();
        ctx.shadowBlur = 0;
      }
    }

    if (sizing(now)) sigma.refresh({ skipIndexation: true });
    if (busy(now) && !document.hidden) raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!raf && !killed) raf = requestAnimationFrame(frame); };
  const onVisible = () => { if (!document.hidden) kick(); };
  document.addEventListener('visibilitychange', onVisible);
  kick();

  return {
    scale,
    /** Whether ripples, signals and halos are drawn (growing in and out always runs, it is how nodes appear). */
    setEnabled(on: boolean) { enabled = on; kick(); },
    ripple(i: number, color: string, delay = 0) { if (ripples.length < MAX) ripples.push({ i, color, t0: performance.now() + delay, dur: RIPPLE_MS }); kick(); },
    signal(a: number, b: number, color: string, delay = 0) { if (signals.length < MAX) signals.push({ a, b, color, t0: performance.now() + delay, dur: SIGNAL_MS }); kick(); },
    glow(i: number, color: string) { glows.set(i, { t0: performance.now(), color }); kick(); },
    born(i: number) { born.set(i, performance.now()); kick(); },
    die(i: number, done: () => void) { dying.set(i, { t0: performance.now(), done }); kick(); },
    replayIntro() { if (opts.introDelay) { introStart = performance.now(); kick(); } },
    kill() {
      killed = true; cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisible);
      sigma.killLayer('atlas-motion');
    },
  };
}

/** "#rrggbb" + alpha → rgba(). */
function withAlpha(hex: string, a: number) {
  const n = parseInt(hex.slice(1, 7), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}
