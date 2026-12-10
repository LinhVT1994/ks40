/**
 * Drawing by hand on a free board's background. A stroke is a pen's colour (`c`), its width (`w`), whether it is
 * the highlighter (`h`, wide and see-through), and its points, flat: [x, y, x, y, …], `x` a fraction of the board's
 * width and `y` pixels from its top, as the board's sticky notes are laid, so a circle drawn round a note stays round it.
 */

/**
 * A board's span: a fixed width in its middle, which `x` is a fraction of (below 0 or past 1, out to the sides of a
 * wider board), for its notes and its drawing alike. So they sit the same, together, in the middle of any screen,
 * however wide: a wider one only has more room on either side.
 */
export const BOARD_SPAN = 1200;
/** Where `x` is, in pixels from the left of a board `w` wide. */
export const boardLeft = (x: number, w: number) => (w - BOARD_SPAN) / 2 + x * BOARD_SPAN;
/** The `x` of a point `left` pixels from the left of a board `w` wide. */
export const boardX = (left: number, w: number) => (left - (w - BOARD_SPAN) / 2) / BOARD_SPAN;
/** An `x` as it is kept: out to the sides of a board up to five spans wide (6000 pixels). */
export const keptX = (x: number) => Math.round(Math.min(3, Math.max(-2, x)) * 10000) / 10000;

export const DRAW_INKS = [
  { key: 'ink', name: 'Mực', hex: '#27272a' },
  { key: 'red', name: 'Đỏ', hex: '#e11d48' },
  { key: 'orange', name: 'Cam', hex: '#f97316' },
  { key: 'green', name: 'Xanh lá', hex: '#16a34a' },
  { key: 'blue', name: 'Xanh dương', hex: '#2563eb' },
  { key: 'purple', name: 'Tím', hex: '#9333ea' },
] as const;
export type DrawInk = (typeof DRAW_INKS)[number]['key'];

/** The highlighter's colours: drawn wide, under a see-through veil. */
export const DRAW_MARKERS = [
  { key: 'yellow', name: 'Vàng', hex: '#facc15' },
  { key: 'pink', name: 'Hồng', hex: '#f472b6' },
  { key: 'sky', name: 'Xanh', hex: '#38bdf8' },
] as const;

export const DRAW_WIDTHS = [
  { key: 2, name: 'Mảnh' },
  { key: 4, name: 'Vừa' },
  { key: 8, name: 'Đậm' },
] as const;
export const MARKER_WIDTH = 18;

/**
 * The shapes drawn by dragging from one corner to the other: a stroke with a shape (`g`) has just those two points,
 * and may be filled (`f`) with a veil of its colour.
 */
export const SHAPES = [
  { key: 'rect', name: 'Hình chữ nhật', short: 'Chữ nhật' },
  { key: 'ellipse', name: 'Hình tròn', short: 'Tròn' },
  { key: 'tri', name: 'Tam giác', short: 'Tam giác' },
  { key: 'diamond', name: 'Hình thoi', short: 'Thoi' },
  { key: 'line', name: 'Đường thẳng', short: 'Đường thẳng' },
  { key: 'arrow', name: 'Mũi tên', short: 'Mũi tên' },
] as const;
export type ShapeKind = (typeof SHAPES)[number]['key'];
/** Shapes that have an inside, to fill. */
export const hasInside = (g: ShapeKind) => g !== 'line' && g !== 'arrow';

export type Stroke = { c: string; w: number; h?: true; g?: ShapeKind; f?: true; p: number[] };
/** Words written on the board: where (`x` a fraction of the width, `y` pixels), their colour, size and text. */
export type Label = { c: string; s: number; x: number; y: number; t: string; b?: string; bs?: BorderStyle };

/** A label's border, when it has one: its colour (`b`, an ink) and its kind (`bs`). */
export const BORDER_STYLES = [
  { key: 'round', name: 'Bo tròn' },
  { key: 'box', name: 'Vuông' },
  { key: 'dashed', name: 'Nét đứt' },
] as const;
export type BorderStyle = (typeof BORDER_STYLES)[number]['key'];
/** A picture from the library (stickers.ts): which (`k`), where, how big (`z`, pixels), and in its own colours or an ink (`c`). */
export type Pic = { k: string; x: number; y: number; z: number; c?: string };
/** An image the member put on the board: its address (`u`), where, its width (`z`) and its height over its width (`r`). */
export type Photo = { u: string; x: number; y: number; z: number; r: number };
export type Mark = Stroke | Label | Pic | Photo;
export const isLabel = (m: Mark): m is Label => 't' in m;
export const isPic = (m: Mark): m is Pic => 'k' in m;
export const isPhoto = (m: Mark): m is Photo => 'u' in m;
export const isStroke = (m: Mark): m is Stroke => 'p' in m;
/** Marks laid as boxes on the board (words, pictures, images), rather than drawn as strokes. */
export const isBox = (m: Mark): m is Label | Pic | Photo => !isStroke(m);

export const PIC_SIZE = { min: 40, max: 800, usual: 180 } as const;
export const PHOTO_SIZE = { min: 60, max: 1400, usual: 360 } as const;

export const LABEL_SIZES = [
  { key: 20, name: 'Nhỏ' },
  { key: 30, name: 'Vừa' },
  { key: 44, name: 'Lớn' },
] as const;
export const LABEL_LIMIT = 400;

export const DRAW_LIMITS = { strokes: 600, points: 3000, y: 40000 } as const;

import { STICKER_KEYS } from './stickers';

const COLOURS = new Set<string>([...DRAW_INKS, ...DRAW_MARKERS].map(c => c.key));
const WIDTHS = new Set<number>([...DRAW_WIDTHS.map(w => w.key), MARKER_WIDTH]);
export const colourOf = (key: string) => [...DRAW_INKS, ...DRAW_MARKERS].find(c => c.key === key)?.hex ?? DRAW_INKS[0].hex;

/** A drawing as stored, kept to what can be drawn: anything else is dropped, and points are rounded. */
export function readDrawing(v: unknown): Mark[] {
  if (!Array.isArray(v)) return [];
  const out: Mark[] = [];
  for (const s of v.slice(0, DRAW_LIMITS.strokes)) {
    if (!s || typeof s !== 'object') continue;
    const { c, w, h, g, f, p, s: size, x, y, t, b, bs, k, z, u, r } = s as Record<string, unknown>;
    const at = typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y)
      ? { x: keptX(x), y: Math.round(Math.min(DRAW_LIMITS.y, Math.max(0, y)) * 10) / 10 } : null;
    const box = (lo: number, hi: number) => (typeof z === 'number' && Number.isFinite(z) ? Math.round(Math.min(hi, Math.max(lo, z))) : null);
    if (typeof k === 'string') {
      const zz = box(PIC_SIZE.min, PIC_SIZE.max);
      if (!STICKER_KEYS.has(k) || !at || !zz) continue;
      out.push({ k, ...at, z: zz, ...(typeof c === 'string' && DRAW_INKS.some(i => i.key === c) && { c }) });
      continue;
    }
    if (typeof u === 'string') {
      // Only an address on this site or its storage: the server checks it is one of its own images.
      const zz = box(PHOTO_SIZE.min, PHOTO_SIZE.max);
      if (!/^(\/uploads\/|https:\/\/)[\w./:-]+$/.test(u) || u.length > 400 || u.includes('..') || !at || !zz) continue;
      const ratio = typeof r === 'number' && Number.isFinite(r) ? Math.round(Math.min(10, Math.max(0.1, r)) * 1000) / 1000 : 0.75;
      out.push({ u, ...at, z: zz, r: ratio });
      continue;
    }
    if (typeof t === 'string') {
      const text = t.replace(/\r/g, '').slice(0, LABEL_LIMIT);
      if (!text.trim() || typeof c !== 'string' || !DRAW_INKS.some(i => i.key === c) || !LABEL_SIZES.some(l => l.key === size)
        || typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) continue;
      const border = typeof b === 'string' && DRAW_INKS.some(i => i.key === b)
        ? { b, bs: BORDER_STYLES.some(k => k.key === bs) ? (bs as BorderStyle) : 'round' as const } : {};
      out.push({ c, s: size as number, x: keptX(x), y: Math.round(Math.min(DRAW_LIMITS.y, Math.max(0, y)) * 10) / 10, t: text, ...border });
      continue;
    }
    if (typeof c !== 'string' || !COLOURS.has(c) || typeof w !== 'number' || !WIDTHS.has(w) || !Array.isArray(p)) continue;
    const pts: number[] = [];
    for (let i = 0; i + 1 < Math.min(p.length, DRAW_LIMITS.points * 2); i += 2) {
      const x = p[i], y = p[i + 1];
      if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) continue;
      pts.push(keptX(x), Math.round(Math.min(DRAW_LIMITS.y, Math.max(0, y)) * 10) / 10);
    }
    if (pts.length < 2) continue;
    const shape = SHAPES.find(sh => sh.key === g)?.key;
    if (shape) {
      if (pts.length < 4 || h === true) continue;
      out.push({ c, w, g: shape, ...(f === true && hasInside(shape) && { f: true as const }), p: pts.slice(0, 4) });
      continue;
    }
    out.push({ c, w, ...(h === true && { h: true as const }), p: pts });
  }
  return out;
}

/** A stroke's SVG path on a board this wide: smoothed through the midpoints of its points. */
export function strokePath(p: number[], width: number): string {
  const X = (i: number) => (p[i] * width).toFixed(1), Y = (i: number) => p[i + 1].toFixed(1);
  if (p.length <= 2) return `M${X(0)} ${Y(0)}l0.01 0`;
  if (p.length <= 4) return `M${X(0)} ${Y(0)}L${X(2)} ${Y(2)}`;
  let d = `M${X(0)} ${Y(0)}`;
  for (let i = 2; i < p.length - 2; i += 2) {
    const mx = (((p[i] + p[i + 2]) / 2) * width).toFixed(1), my = ((p[i + 1] + p[i + 3]) / 2).toFixed(1);
    d += `Q${X(i)} ${Y(i)} ${mx} ${my}`;
  }
  return d + `L${X(p.length - 2)} ${Y(p.length - 2)}`;
}

/** A shape's outline, in pixels on a board this wide: its corners in order, back to the first (or the line's two ends). */
export function shapePoints(s: Stroke, width: number): number[] {
  const [x0, y0, x1, y1] = [s.p[0] * width, s.p[1], (s.p[2] ?? s.p[0]) * width, s.p[3] ?? s.p[1]];
  const l = Math.min(x0, x1), r = Math.max(x0, x1), t = Math.min(y0, y1), b = Math.max(y0, y1), mx = (l + r) / 2, my = (t + b) / 2;
  switch (s.g) {
    case 'rect': return [l, t, r, t, r, b, l, b, l, t];
    case 'tri': return [mx, t, r, b, l, b, mx, t];
    case 'diamond': return [mx, t, r, my, mx, b, l, my, mx, t];
    case 'ellipse': {
      const out: number[] = [];
      for (let i = 0; i <= 32; i++) { const a = (i / 32) * Math.PI * 2; out.push(mx + ((r - l) / 2) * Math.cos(a), my + ((b - t) / 2) * Math.sin(a)); }
      return out;
    }
    default: return [x0, y0, x1, y1];
  }
}

/** A stroke's points in pixels on a board this wide: as drawn, or a shape's outline. */
export function markPoints(s: Stroke, width: number): number[] {
  return s.g ? shapePoints(s, width) : s.p.map((v, i) => (i % 2 ? v : v * width));
}

/** A stroke's SVG path on a board this wide: a shape's outline (an arrow with its head), or smoothed through its points. */
export function markPath(s: Stroke, width: number): string {
  if (!s.g) return strokePath(s.p, width);
  const q = shapePoints(s, width).map(v => v.toFixed(1));
  let d = `M${q[0]} ${q[1]}` + q.slice(2).map((v, i) => (i % 2 ? ` ${v}` : `L${v}`)).join('');
  if (s.g === 'arrow') {
    const [x0, y0, x1, y1] = shapePoints(s, width), a = Math.atan2(y1 - y0, x1 - x0), len = 10 + s.w * 2.5;
    const wing = (k: number) => `${(x1 - len * Math.cos(a + k)).toFixed(1)} ${(y1 - len * Math.sin(a + k)).toFixed(1)}`;
    d += `M${wing(0.45)}L${q[2]} ${q[3]}L${wing(-0.45)}`;
  }
  return s.g === 'line' || s.g === 'arrow' ? d : d + 'Z';
}

/** Whether a point (in pixels) touches a stroke (a shape: its outline, or inside it when filled), for the eraser. */
export function touches(s: Stroke, x: number, y: number, width: number, reach = 8): boolean {
  const r = s.w / 2 + reach;
  const p = markPoints(s, width);
  if (s.f) {
    const [l, t, rr, b] = [Math.min(...p.filter((_, i) => i % 2 === 0)), Math.min(...p.filter((_, i) => i % 2)), Math.max(...p.filter((_, i) => i % 2 === 0)), Math.max(...p.filter((_, i) => i % 2))];
    if (x >= l && x <= rr && y >= t && y <= b) return true;
  }
  for (let i = 0; i < p.length; i += 2) {
    const ax = p[i], ay = p[i + 1];
    const bx = i + 2 < p.length ? p[i + 2] : ax, by = i + 2 < p.length ? p[i + 3] : ay;
    const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len)) : 0;
    if (Math.hypot(ax + t * dx - x, ay + t * dy - y) <= r) return true;
  }
  return false;
}
