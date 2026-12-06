import type Graph from 'graphology';
import type Sigma from 'sigma';

/*
 * The brain map's motion, drawn on a canvas sigma puts between its edge and node layers:
 *  - signals: small glowing pulses running along the curved edges, like neurons firing. When a node is
 *    focused, they fire from it towards its neighbours, faster.
 *  - halos: rings spreading from the focused node, and slowly from projects whose logs have errors.
 * The intro (nodes growing in) is read by the reducers through introScale().
 * Nothing runs when the user prefers reduced motion, while the tab is hidden or the map is off screen.
 */

export type MotionState = {
  shown: Set<string>;
  lit: Set<string> | null;
  focus: string | null;
};

type Pulse = { edge: string; from: string; to: string; t0: number; dur: number; color: string };
type Pt = { x: number; y: number };

const INTRO = { grow: 520, project: 70, hub: 260, session: 480 };
const MAX_PULSES = 48;

const easeOutBack = (t: number) => { const c = 1.6; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; };

/** 0 → 1 (with a little overshoot) as a node grows in during the intro; 1 afterwards. */
export function introScale(start: number, now: number, kind: string, order: number, salt: number) {
  const delay = kind === 'project' ? order * INTRO.project : (kind === 'session' ? INTRO.session : INTRO.hub) + salt * 260;
  const t = (now - start - delay) / INTRO.grow;
  return t <= 0 ? 0 : t >= 1 ? 1 : easeOutBack(t);
}
export const INTRO_MS = 1500 + INTRO.grow;

/** The point at `t` on the edge as @sigma/edge-curve draws it (quadratic, control point off the middle). */
function onCurve(a: Pt, b: Pt, t: number, curvature = 0.25): Pt {
  const dx = b.x - a.x, dy = b.y - a.y;
  const c = { x: (a.x + b.x) / 2 + dy * curvature, y: (a.y + b.y) / 2 - dx * curvature };
  const u = 1 - t;
  return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y };
}

type Attrs = { x: number; y: number; kind: string; strong?: string };

export function startMotion<N extends Attrs, E extends { strong: string }>(opts: {
  sigma: Sigma<N, E>;
  graph: Graph<N, E>;
  state: () => MotionState;
  alerts: Map<string, string>;
  /** Called every frame while the intro runs, so the reducers re-read introScale(). */
  onIntroFrame: () => void;
  introStart: number;
}) {
  const { sigma, graph, state, alerts } = opts;
  const canvas = sigma.createCanvas('motion', { afterLayer: 'edges' });
  const ctx = canvas.getContext('2d')!;
  const container = sigma.getContainer();

  let pulses: Pulse[] = [];
  let lastSpawn = 0, raf = 0, visible = true, stopped = false;

  const vp = (node: string) => sigma.graphToViewport(graph.getNodeAttributes(node));
  const radius = (node: string) => sigma.scaleSize(sigma.getNodeDisplayData(node)?.size ?? 0);

  const spawn = (now: number) => {
    const { shown, lit, focus } = state();
    if (pulses.length >= MAX_PULSES) return;
    let edge: string | undefined, from: string, to: string;
    if (focus && shown.has(focus)) {
      const list = graph.edges(focus).filter(e => shown.has(graph.opposite(focus, e)));
      if (!list.length) return;
      edge = list[Math.floor(Math.random() * list.length)];
      from = focus; to = graph.opposite(focus, edge);
    } else {
      // A random visible edge, either way along it; within a search, only between matches.
      for (let i = 0; i < 6 && !edge; i++) {
        const e = graph.edges()[Math.floor(Math.random() * graph.size)];
        if (!e) return;
        const [s, t] = graph.extremities(e);
        if (shown.has(s) && shown.has(t) && (!lit || (lit.has(s) && lit.has(t)))) edge = e;
      }
      if (!edge) return;
      [from, to] = Math.random() < 0.5 ? graph.extremities(edge) : graph.extremities(edge).reverse() as [string, string];
    }
    const a = vp(from), b = vp(to);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    pulses.push({ edge, from, to, t0: now, dur: Math.min(2200, 500 + len * 3.2), color: graph.getEdgeAttribute(edge, 'strong') });
  };

  const ring = (p: Pt, r: number, phase: number, color: string, alpha: number) => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * (1 + phase * 1.6) + 2, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha * (1 - phase);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.globalAlpha = 1;
  };

  const frame = (now: number) => {
    raf = 0;
    if (stopped || !visible) return;
    const dpr = window.devicePixelRatio || 1;
    const w = container.offsetWidth, h = container.offsetHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      // Without a CSS size the canvas shows at its pixel size, i.e. doubled on a Retina screen.
      canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    if (now - opts.introStart < INTRO_MS) opts.onIntroFrame();
    const { shown, focus } = state();

    // Spawn: faster around a focused node; none until the intro has mostly played.
    const every = focus ? 110 : 240;
    if (now - opts.introStart > 900 && now - lastSpawn > every) { lastSpawn = now; spawn(now); if (focus) spawn(now); }

    // Halos: alerts slowly, the focused node faster.
    for (const [node, color] of alerts) {
      if (!shown.has(node)) continue;
      const p = vp(node), r = radius(node);
      ring(p, r, ((now / 2400) % 1), color, 0.55);
    }
    if (focus && shown.has(focus) && graph.hasNode(focus)) {
      const p = vp(focus), r = radius(focus);
      const color = graph.getNodeAttribute(focus, 'kind') === 'project' ? 'rgba(0,113,227,0.9)' : 'rgba(139,92,246,0.9)';
      ring(p, r, (now / 1500) % 1, color, 0.6);
      ring(p, r, (now / 1500 + 0.5) % 1, color, 0.6);
    }

    // Signals.
    pulses = pulses.filter(p => now - p.t0 < p.dur && graph.hasEdge(p.edge) && shown.has(p.from) && shown.has(p.to));
    for (const p of pulses) {
      const a = vp(p.from), b = vp(p.to);
      // Curvature follows the edge's own direction (source → target), so walk it the same way.
      const forward = graph.source(p.edge) === p.from;
      const k = (now - p.t0) / p.dur;
      const t = 0.5 - Math.cos(Math.PI * k) / 2; // ease in-out
      const at = (s: number) => (forward ? onCurve(a, b, s) : onCurve(b, a, 1 - s));
      for (let i = 6; i >= 1; i--) {
        const s = t - i * 0.022;
        if (s < 0) continue;
        const q = at(s);
        ctx.beginPath(); ctx.arc(q.x, q.y, 2.4 - i * 0.25, 0, Math.PI * 2);
        ctx.fillStyle = p.color; ctx.globalAlpha = 0.5 * (1 - i / 7); ctx.fill();
      }
      const q = at(t);
      const glow = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, 9);
      // Fade to the same colour at zero alpha, not to transparent black (which reads grey).
      glow.addColorStop(0, p.color); glow.addColorStop(1, p.color.replace(/[\d.]+\)$/, '0)'));
      ctx.globalAlpha = Math.sin(Math.PI * k) * 0.9 + 0.1;
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(q.x, q.y, 9, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(q.x, q.y, 1.6, 0, Math.PI * 2); ctx.fill();
    }

    raf = requestAnimationFrame(frame);
  };

  const wake = () => { if (!raf && !stopped && visible && !document.hidden) raf = requestAnimationFrame(frame); };
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); });
  io.observe(container);
  const onVis = () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else wake(); };
  document.addEventListener('visibilitychange', onVis);
  wake();

  return () => {
    stopped = true;
    cancelAnimationFrame(raf);
    io.disconnect();
    document.removeEventListener('visibilitychange', onVis);
    sigma.killLayer('motion');
  };
}
