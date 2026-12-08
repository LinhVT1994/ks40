import type { ConnectorElement, ConnectorEnd, DesignElement } from './types';

/**
 * A connector's line, worked out from its ends each time it is drawn: an end on an element meets that element's edge
 * (a box's side, a circle's rim, a diamond's slope), so moving a box carries its lines along. Shared by the page and
 * the studio. Everything is in page units.
 */

type Pt = { x: number; y: number };
export type ConnectorPath = {
  d: string;
  start: Pt; end: Pt;
  /** Unit directions: how the line leaves its start, and how it arrives at its end (for the heads). */
  outDir: Pt; inDir: Pt;
  /** Where its label sits. */
  mid: Pt;
};

const len = (p: Pt) => Math.hypot(p.x, p.y) || 1;
const unit = (p: Pt) => { const l = len(p); return { x: p.x / l, y: p.y / l }; };
const sub = (a: Pt, b: Pt) => ({ x: a.x - b.x, y: a.y - b.y });
const centre = (e: DesignElement): Pt => ({ x: e.x + e.w / 2, y: e.y + e.h / 2 });

/** The element an end sits on, if it is still on the page (and is not itself a connector). */
export function endTarget(end: ConnectorEnd, els: DesignElement[]): DesignElement | undefined {
  return end.id ? els.find(e => e.id === end.id && e.type !== 'connector') : undefined;
}

/** Where the ray from an element's centre towards `toward` leaves the element. */
function edgePoint(e: DesignElement, toward: Pt): Pt {
  const c = centre(e);
  const d = sub(toward, c);
  if (!d.x && !d.y) return c;
  const hw = e.w / 2, hh = e.h / 2;
  const ax = Math.abs(d.x), ay = Math.abs(d.y);
  let t: number;
  if (e.type === 'shape' && e.shape === 'circle') t = 1 / Math.hypot(d.x / hw, d.y / hh);
  else if (e.type === 'shape' && e.shape === 'diamond') t = 1 / (ax / hw + ay / hh);
  else t = Math.min(ax ? hw / ax : Infinity, ay ? hh / ay : Infinity);
  return { x: c.x + d.x * t, y: c.y + d.y * t };
}

/** The middle of the side facing a direction (a diamond's corner, a circle's rim). */
function sidePoint(e: DesignElement, side: 'n' | 's' | 'e' | 'w'): Pt {
  const c = centre(e);
  if (side === 'e') return { x: e.x + e.w, y: c.y };
  if (side === 'w') return { x: e.x, y: c.y };
  if (side === 's') return { x: c.x, y: e.y + e.h };
  return { x: c.x, y: e.y };
}
const SIDE_DIR = { n: { x: 0, y: -1 }, s: { x: 0, y: 1 }, e: { x: 1, y: 0 }, w: { x: -1, y: 0 } } as const;

/** How far back from the tip a line stops so it doesn't poke through its head. */
export const headSize = (sw: number) => 4 + sw * 2.6;

export function connectorPath(c: ConnectorElement, els: DesignElement[]): ConnectorPath {
  const a = endTarget(c.from, els), b = endTarget(c.to, els);
  const ac = a ? centre(a) : { x: c.from.x, y: c.from.y };
  const bc = b ? centre(b) : { x: c.to.x, y: c.to.y };
  const route = c.route ?? 'straight';
  const sw = c.strokeWidth ?? 2;
  const back = headSize(sw) * 0.75;

  let s: Pt, e: Pt, outDir: Pt, inDir: Pt;
  // An elbow between boxes apart both ways bends once (an L): up first when it climbs back, as a loop does, else
  // sideways first, so it goes round what sits between rather than through it.
  const boxA = a ?? { x: ac.x, y: ac.y, w: 0, h: 0 }, boxB = b ?? { x: bc.x, y: bc.y, w: 0, h: 0 };
  const apartX = boxB.x > boxA.x + boxA.w + 8 || boxA.x > boxB.x + boxB.w + 8;
  const apartY = boxB.y > boxA.y + boxA.h + 8 || boxA.y > boxB.y + boxB.h + 8;
  const ell = route === 'elbow' && apartX && apartY;
  // Boxes one above the other go up or down first, side by side across first; otherwise the longer way.
  const horizontal = apartX && !apartY ? true : apartY && !apartX ? false : Math.abs(bc.x - ac.x) >= Math.abs(bc.y - ac.y);
  if (ell) {
    const vFirst = bc.y < ac.y;
    const sSide = vFirst ? (bc.y >= ac.y ? 's' : 'n') : (bc.x >= ac.x ? 'e' : 'w');
    const eSide = vFirst ? (ac.x >= bc.x ? 'e' : 'w') : (ac.y >= bc.y ? 's' : 'n');
    s = a ? sidePoint(a, sSide) : ac;
    e = b ? sidePoint(b, eSide) : bc;
    outDir = SIDE_DIR[sSide];
    const ed = SIDE_DIR[eSide];
    inDir = { x: -ed.x, y: -ed.y };
  } else if (route === 'straight') {
    s = a ? edgePoint(a, bc) : ac;
    e = b ? edgePoint(b, ac) : bc;
    outDir = inDir = unit(sub(e, s));
  } else {
    const sSide = horizontal ? (bc.x >= ac.x ? 'e' : 'w') : (bc.y >= ac.y ? 's' : 'n');
    const eSide = ({ e: 'w', w: 'e', n: 's', s: 'n' } as const)[sSide];
    s = a ? sidePoint(a, sSide) : ac;
    e = b ? sidePoint(b, eSide) : bc;
    if (route === 'elbow') {
      outDir = horizontal ? { x: Math.sign(e.x - s.x) || 1, y: 0 } : { x: 0, y: Math.sign(e.y - s.y) || 1 };
      inDir = outDir;
    } else {
      outDir = a ? SIDE_DIR[sSide] : unit(sub(e, s));
      const ed = SIDE_DIR[eSide];
      inDir = b ? { x: -ed.x, y: -ed.y } : unit(sub(e, s));
    }
  }

  // The drawn line stops short of a head, which is drawn up to the true end.
  const s2 = c.startHead && c.startHead !== 'none' ? { x: s.x + outDir.x * back, y: s.y + outDir.y * back } : s;
  const endHead = c.endHead ?? 'arrow';
  const e2 = endHead !== 'none' ? { x: e.x - inDir.x * back, y: e.y - inDir.y * back } : e;

  let d: string, mid: Pt;
  const f = (n: number) => Math.round(n * 10) / 10;
  if (ell) {
    const vFirst = outDir.y !== 0;
    d = vFirst
      ? `M${f(s2.x)},${f(s2.y)} V${f(e2.y)} H${f(e2.x)}`
      : `M${f(s2.x)},${f(s2.y)} H${f(e2.x)} V${f(e2.y)}`;
    mid = vFirst ? { x: s.x, y: (s.y + e.y) / 2 } : { x: (s.x + e.x) / 2, y: s.y };
  } else if (route === 'elbow') {
    if (horizontal) {
      const mx = (s.x + e.x) / 2;
      d = `M${f(s2.x)},${f(s2.y)} H${f(mx)} V${f(e2.y)} H${f(e2.x)}`;
      mid = { x: mx, y: (s.y + e.y) / 2 };
    } else {
      const my = (s.y + e.y) / 2;
      d = `M${f(s2.x)},${f(s2.y)} V${f(my)} H${f(e2.x)} V${f(e2.y)}`;
      mid = { x: (s.x + e.x) / 2, y: my };
    }
  } else if (route === 'curve') {
    const k = Math.max(30, Math.hypot(e.x - s.x, e.y - s.y) / 2.5);
    const c1 = { x: s.x + outDir.x * k, y: s.y + outDir.y * k };
    const c2 = { x: e.x - inDir.x * k, y: e.y - inDir.y * k };
    d = `M${f(s2.x)},${f(s2.y)} C${f(c1.x)},${f(c1.y)} ${f(c2.x)},${f(c2.y)} ${f(e2.x)},${f(e2.y)}`;
    mid = { x: (s.x + 3 * c1.x + 3 * c2.x + e.x) / 8, y: (s.y + 3 * c1.y + 3 * c2.y + e.y) / 8 };
  } else {
    d = `M${f(s2.x)},${f(s2.y)} L${f(e2.x)},${f(e2.y)}`;
    mid = { x: (s.x + e.x) / 2, y: (s.y + e.y) / 2 };
  }
  return { d, start: s, end: e, outDir, inDir, mid };
}

/** A head's outline at `tip`, pointing along `dir`. */
export function headShape(kind: 'arrow' | 'dot', tip: Pt, dir: Pt, sw: number): { kind: 'polygon'; points: string } | { kind: 'circle'; cx: number; cy: number; r: number } {
  const L = headSize(sw);
  if (kind === 'dot') return { kind: 'circle', cx: tip.x - dir.x * L * 0.45, cy: tip.y - dir.y * L * 0.45, r: L * 0.45 };
  const bx = tip.x - dir.x * L, by = tip.y - dir.y * L;
  const nx = -dir.y * L * 0.5, ny = dir.x * L * 0.5;
  const f = (n: number) => Math.round(n * 10) / 10;
  return { kind: 'polygon', points: `${f(tip.x)},${f(tip.y)} ${f(bx + nx)},${f(by + ny)} ${f(bx - nx)},${f(by - ny)}` };
}

/** The box a connector last took up, kept on the element so sorting and the studio's outline have something. */
export function connectorBounds(p: ConnectorPath) {
  const x = Math.min(p.start.x, p.end.x), y = Math.min(p.start.y, p.end.y);
  return { x: Math.round(x), y: Math.round(y), w: Math.max(1, Math.round(Math.abs(p.end.x - p.start.x))), h: Math.max(1, Math.round(Math.abs(p.end.y - p.start.y))) };
}
