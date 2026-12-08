/**
 * A chapter designed page by page, like a picture book or a magazine: each page has a fixed size (600 × 800, three by
 * four) and a background, with text boxes, pictures and shapes placed on it. The author's AI lays the pages out from
 * the chapter's content and the author edits them. Readers see the pages scaled to their screen, the layout kept.
 *
 * The design comes from authors and their AI, so it is read through parseDesign: anything unknown or unsafe is dropped
 * (only https or site-relative pictures, plain colours, sizes within the page).
 */

export const PAGE_W = 600;
export const PAGE_H = 800;

export type Fill = {
  color?: string;
  /** Two or three colours, top-left to bottom-right unless an angle is given. */
  gradient?: { from: string; to: string; via?: string; angle?: number };
  image?: { src: string; fit?: 'cover' | 'contain'; opacity?: number; position?: string };
};

export type TextFont = 'serif' | 'sans' | 'display' | 'mono';

type Box = {
  id: string;
  /** Position and size in page units (the page is 600 wide, 800 tall). */
  x: number; y: number; w: number; h: number;
  rotate?: number;
  opacity?: number;
};

export type TextElement = Box & {
  type: 'text';
  /** Paragraphs split by a blank line; "- " starts a list item; **bold** and *italic* inline. */
  text: string;
  font?: TextFont;
  /** In page units: 16 reads as body text, 40 and up as a title. */
  size?: number;
  weight?: 400 | 500 | 600 | 700 | 800;
  color?: string;
  align?: 'left' | 'center' | 'right';
  valign?: 'top' | 'middle' | 'bottom';
  lineHeight?: number;
  letterSpacing?: number;
  italic?: boolean;
  uppercase?: boolean;
  /** A coloured box behind the text. */
  bg?: string;
  padding?: number;
  radius?: number;
};

export type ImageElement = Box & {
  type: 'image';
  src: string;
  alt?: string;
  fit?: 'cover' | 'contain';
  radius?: number;
  shadow?: boolean;
  caption?: string;
};

export type ShapeElement = Box & {
  type: 'shape';
  shape: 'rect' | 'circle' | 'line';
  fill?: string;
  /** For a line, its colour; for a rect or circle, an outline. */
  stroke?: string;
  strokeWidth?: number;
  radius?: number;
};

export type DesignElement = TextElement | ImageElement | ShapeElement;

export type DesignPage = { id: string; bg?: Fill; elements: DesignElement[] };

export type BookDesign = { version: 1; pages: DesignPage[] };

const COLOR = /^(#[0-9a-f]{3,8}|(rgb|hsl)a?\([\d\s.,%/]+\)|transparent|white|black)$/i;
const color = (v: unknown) => (typeof v === 'string' && COLOR.test(v.trim()) ? v.trim() : undefined);
/** A picture from the web over https, or one of the site's own files. */
const src = (v: unknown) => (typeof v === 'string' && /^(https:\/\/[^\s"'<>]+|\/[^\s"'<>]*)$/.test(v) && !v.startsWith('//') ? v : undefined);
const num = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : undefined);
const str = (v: unknown, max = 4000) => (typeof v === 'string' ? v.slice(0, max) : undefined);
const oneOf = <T extends string | number>(v: unknown, list: readonly T[]) => (list.includes(v as T) ? (v as T) : undefined);
const clean = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

let seq = 0;
const anId = (v: unknown, prefix: string) => (typeof v === 'string' && /^[\w-]{1,40}$/.test(v) ? v : `${prefix}${++seq}`);

function parseFill(v: unknown): Fill | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const f = v as Record<string, unknown>;
  const g = f.gradient as Record<string, unknown> | undefined;
  const im = f.image as Record<string, unknown> | undefined;
  const gradient = g && color(g.from) && color(g.to)
    ? clean({ from: color(g.from)!, to: color(g.to)!, via: color(g.via), angle: num(g.angle, 0, 360) })
    : undefined;
  const image = im && src(im.src)
    ? clean({ src: src(im.src)!, fit: oneOf(im.fit, ['cover', 'contain'] as const), opacity: num(im.opacity, 0, 1), position: typeof im.position === 'string' && /^[\w\s%.-]{1,30}$/.test(im.position) ? im.position : undefined })
    : undefined;
  const fill = clean({ color: color(f.color), gradient, image });
  return Object.keys(fill).length ? fill : undefined;
}

function parseElement(v: unknown): DesignElement | null {
  if (!v || typeof v !== 'object') return null;
  const e = v as Record<string, unknown>;
  const box = {
    id: anId(e.id, 'e'),
    x: num(e.x, -PAGE_W, PAGE_W * 2) ?? 0,
    y: num(e.y, -PAGE_H, PAGE_H * 2) ?? 0,
    w: num(e.w, 1, PAGE_W * 2) ?? 100,
    h: num(e.h, 1, PAGE_H * 2) ?? 100,
    rotate: num(e.rotate, -180, 180),
    opacity: num(e.opacity, 0, 1),
  };
  if (e.type === 'text') {
    const text = str(e.text);
    if (!text) return null;
    return clean({
      ...box, type: 'text' as const, text,
      font: oneOf(e.font, ['serif', 'sans', 'display', 'mono'] as const),
      size: num(e.size, 6, 200),
      weight: oneOf(e.weight, [400, 500, 600, 700, 800] as const),
      color: color(e.color),
      align: oneOf(e.align, ['left', 'center', 'right'] as const),
      valign: oneOf(e.valign, ['top', 'middle', 'bottom'] as const),
      lineHeight: num(e.lineHeight, 0.8, 3),
      letterSpacing: num(e.letterSpacing, -0.1, 0.5),
      italic: e.italic === true || undefined,
      uppercase: e.uppercase === true || undefined,
      bg: color(e.bg),
      padding: num(e.padding, 0, 200),
      radius: num(e.radius, 0, 400),
    });
  }
  if (e.type === 'image') {
    const s = src(e.src);
    if (!s) return null;
    return clean({
      ...box, type: 'image' as const, src: s,
      alt: str(e.alt, 300),
      fit: oneOf(e.fit, ['cover', 'contain'] as const),
      radius: num(e.radius, 0, 400),
      shadow: e.shadow === true || undefined,
      caption: str(e.caption, 300),
    });
  }
  if (e.type === 'shape') {
    const shape = oneOf(e.shape, ['rect', 'circle', 'line'] as const);
    if (!shape) return null;
    return clean({
      ...box, type: 'shape' as const, shape,
      fill: color(e.fill),
      stroke: color(e.stroke),
      strokeWidth: num(e.strokeWidth, 0, 40),
      radius: num(e.radius, 0, 400),
    });
  }
  return null;
}

/** A design as stored or sent, checked and cleaned; null when it holds no page. */
export function parseDesign(v: unknown): BookDesign | null {
  if (!v || typeof v !== 'object') return null;
  const pages = (v as { pages?: unknown }).pages;
  if (!Array.isArray(pages)) return null;
  const out: DesignPage[] = pages.slice(0, 300).flatMap(p => {
    if (!p || typeof p !== 'object') return [];
    const page = p as Record<string, unknown>;
    const elements = Array.isArray(page.elements) ? page.elements.slice(0, 80).map(parseElement).filter((e): e is DesignElement => !!e) : [];
    return [clean({ id: anId(page.id, 'p'), bg: parseFill(page.bg), elements })];
  });
  return out.length ? { version: 1, pages: out } : null;
}

/** The chapter's words, for search, the reading time and readers who can't see the pages (screen readers, MCP). */
export function designText(design: BookDesign): string {
  return design.pages
    .map(p => p.elements
      .filter((e): e is TextElement | ImageElement => e.type === 'text' || (e.type === 'image' && !!(e.alt || e.caption)))
      .sort((a, b) => a.y - b.y || a.x - b.x)
      .map(e => (e.type === 'text' ? e.text : [e.alt, e.caption].filter(Boolean).join(' — ')))
      .join('\n\n'))
    .filter(Boolean)
    .join('\n\n---\n\n');
}
