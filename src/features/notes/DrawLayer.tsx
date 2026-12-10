'use client';

/**
 * Drawing by hand on a free board's background (drawing.ts). The drawing lies under the board's notes; while one
 * draws ("Trang trí"), it comes over them, so a circle can go round a note or an arrow from one to another. A pen, a
 * highlighter, words (click where they go; drag them to move them), an eraser, and a box to pick many marks at once
 * and throw them away (or drag them), and a library of hand-drawn pictures and one's own images, as big as one likes. ⌘Z takes a mark back and ⌘⇧Z
 * puts it again; Esc is done. It saves itself.
 */
import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent as RPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { Circle, Diamond, Eraser, Highlighter, ImagePlus, Loader2, Minus, MoveUpRight, PaintBucket, PenLine, Pentagon, RectangleHorizontal, Redo2, Shapes, Square, SquareDashedMousePointer, Trash2, Triangle, Type, Undo2, X } from 'lucide-react';
import { compressImage } from '@/lib/compress-image';
import { STICKERS, STICKER_GROUPS, stickerOf } from './stickers';
import { toast } from 'sonner';
import { serverDrawings, type DrawingStore } from './boardStore';
import { GROUP_NUDGE_EVENT, type GroupNudge, MARKS_PICKED_EVENT, MARQUEE_EVENT, type MarqueeDetail, NOTES_PICK_EVENT } from './lib';
import { BOARD_SPAN, BORDER_STYLES, DRAW_INKS, DRAW_LIMITS, type BorderStyle, DRAW_MARKERS, DRAW_WIDTHS, LABEL_LIMIT, LABEL_SIZES, MARKER_WIDTH, SHAPES, colourOf, hasInside, isBox, isLabel, isPhoto, isPic, isStroke, markPath, markPoints, PHOTO_SIZE, PIC_SIZE, touches, type ShapeKind, type Label, type Mark, type Photo, type Pic, type Stroke } from './drawing';

type Tool = 'pen' | 'marker' | 'shape' | 'text' | 'eraser' | 'select';
const DRAW_PREFS = 'lenote:draw-prefs';
const noSubscribe = () => () => {};
const SHAPE_ICONS: Record<ShapeKind, typeof Square> = { rect: RectangleHorizontal, ellipse: Circle, tri: Triangle, diamond: Diamond, line: Minus, arrow: MoveUpRight };
const inkOf = (c: string) => (c === 'ink' ? 'var(--ui-ink, #27272a)' : colourOf(c));

/** A picture from the library, in its own colours or in one ink. */
export function PicArt({ k, c, size }: { k: string; c?: string; size: number }) {
  const art = stickerOf(k); if (!art) return null;
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden className="block overflow-visible">
      {art.paths.map((p, i) => (
        <path key={i} d={p.d} strokeWidth={p.w ?? 3.4} strokeLinecap="round" strokeLinejoin="round"
          stroke={c ? inkOf(c) : p.s ?? '#334155'} fill={p.f ? (c ? inkOf(c) : p.f) : 'none'} fillOpacity={p.f && c ? 0.16 : 1} />
      ))}
    </svg>
  );
}
/** How a label's border looks, when it has one. */
const framed = (l: Pick<Label, 'b' | 'bs' | 's'>) => (l.b ? {
  border: `${l.s >= 40 ? 3 : 2}px ${l.bs === 'dashed' ? 'dashed' : 'solid'} ${inkOf(l.b)}`,
  borderRadius: l.bs === 'box' ? 3 : l.bs === 'dashed' ? 10 : Math.round(l.s * 0.55),
  padding: `${Math.round(l.s * 0.12)}px ${Math.round(l.s * 0.38)}px`,
} : {});

export default function DrawLayer({ path, drawing, onDone, store = serverDrawings, photos = true }: {
  path: string; drawing: boolean; onDone: () => void;
  /** Where the drawing is kept: the account, or (someone anonymous) this browser. */
  store?: DrawingStore;
  /** Images from one's own computer can be put on it (they are uploaded: only with an account). */
  photos?: boolean;
}) {
  const box = useRef<SVGSVGElement>(null);
  // Its bars are put on the page's body, which there is none of on the server: only once in the browser (the tools
  // are open from the start, so they would be drawn there too).
  const inBrowser = useSyncExternalStore(noSubscribe, () => true, () => false);
  // The board's width; `x` is a fraction of its span in the middle (BOARD_SPAN), `o` where that starts.
  const [boardW, setBoardW] = useState(0);
  const [mid, setMid] = useState<number | null>(null);
  const width = boardW ? BOARD_SPAN : 0, o = (boardW - BOARD_SPAN) / 2;
  /** An `x` kept on the board as it is on this screen. */
  const onBoardX = (x: number) => Math.min((boardW - o) / BOARD_SPAN, Math.max(-o / BOARD_SPAN, x));
  const [strokes, setStrokes] = useState<Mark[]>([]);
  const [current, setCurrent] = useState<Stroke | null>(null);
  const [tool, setTool] = useState<Tool>('pen');
  const [ink, setInk] = useState<string>('ink');
  const [marker, setMarker] = useState<string>('yellow');
  const [thick, setThick] = useState<number>(4);
  const [shape, setShape] = useState<ShapeKind>('rect');
  const [fill, setFill] = useState(false);
  const [past, setPast] = useState<Mark[][]>([]);
  const [future, setFuture] = useState<Mark[][]>([]);
  const [size, setSize] = useState<number>(30);
  const [border, setBorder] = useState<string | null>(null);
  const [borderStyle, setBorderStyle] = useState<BorderStyle>('round');
  const [picInk, setPicInk] = useState<string | null>(null);
  // The pen, colours and sizes last used are kept on this device, and are there again the next time.
  const prefsRead = useRef(false);
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const o = JSON.parse(localStorage.getItem(DRAW_PREFS) ?? '{}') as Record<string, unknown>;
        if (o.tool === 'pen' || o.tool === 'marker' || o.tool === 'shape' || o.tool === 'text') setTool(o.tool);
        if (SHAPES.some(g => g.key === o.shape)) setShape(o.shape as ShapeKind);
        if (typeof o.fill === 'boolean') setFill(o.fill);
        if (DRAW_INKS.some(c => c.key === o.ink)) setInk(o.ink as string);
        if (DRAW_MARKERS.some(c => c.key === o.marker)) setMarker(o.marker as string);
        if (DRAW_WIDTHS.some(w => w.key === o.thick)) setThick(o.thick as number);
        if (LABEL_SIZES.some(z => z.key === o.size)) setSize(o.size as number);
        if (o.border === null || DRAW_INKS.some(c => c.key === o.border)) setBorder(o.border as string | null);
        if (BORDER_STYLES.some(b => b.key === o.borderStyle)) setBorderStyle(o.borderStyle as BorderStyle);
        if (o.picInk === null || DRAW_INKS.some(c => c.key === o.picInk)) setPicInk(o.picInk as string | null);
      } catch { /* nothing kept, or not readable: the usual ones */ }
      prefsRead.current = true;
    });
  }, []);
  useEffect(() => {
    if (!prefsRead.current) return;
    try { localStorage.setItem(DRAW_PREFS, JSON.stringify({ tool: tool === 'eraser' || tool === 'select' ? undefined : tool, ink, marker, thick, size, border, borderStyle, picInk, shape, fill })); } catch { /* full or blocked */ }
  }, [tool, ink, marker, thick, size, border, borderStyle, picInk, shape, fill]);
  const [borderOpen, setBorderOpen] = useState(false);
  const borderBox = useRef<HTMLDivElement>(null);
  // The border's settings close on a click anywhere else.
  useEffect(() => {
    if (!borderOpen) return;
    // pointerdown, not mousedown: drawing on the board cancels the mouse events that follow it.
    const away = (e: PointerEvent) => { if (!borderBox.current?.contains(e.target as Node)) setBorderOpen(false); };
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [borderOpen]);
  /** The box being dragged to pick marks, in pixels, and the marks picked. */
  const [area, setArea] = useState<{ x0: number; y0: number; x1: number; y1: number; cx0: number; cy0: number } | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [library, setLibrary] = useState(false);
  const [uploading, setUploading] = useState(false);
  const libraryBox = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const sizing = useRef<{ index: number; x: number; z: number; before: Mark[] } | null>(null);
  useEffect(() => {
    if (!library) return;
    const away = (e: PointerEvent) => { if (!libraryBox.current?.contains(e.target as Node)) setLibrary(false); };
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [library]);
  // The shapes to pick from, in a box over the shapes' button; closed on a click anywhere else.
  const [shapesOpen, setShapesOpen] = useState(false);
  const shapesBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!shapesOpen) return;
    const away = (e: PointerEvent) => { if (!shapesBox.current?.contains(e.target as Node)) setShapesOpen(false); };
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [shapesOpen]);
  /** The words being written: a new label (index null) or one already there. */
  const [editing, setEditing] = useState<{ index: number | null; label: Label } | null>(null);
  const editor = useRef<HTMLDivElement>(null);
  const moving = useRef<{ index: number; dx: number; dy: number; moved: boolean; before: Mark[] } | null>(null);
  const [sure, setSure] = useState(false);
  const live = useRef<Stroke | null>(null);
  const erasing = useRef<Mark[] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<Mark[] | null>(null);

  useEffect(() => {
    let on = true;
    void store.load(path).then(res => { if (on && res.ok) setStrokes(res.note); });
    return () => { on = false; };
  }, [path, store]);

  useEffect(() => {
    const el = box.current?.parentElement; if (!el) return;
    // The tools are held in the middle of the board, not of the window (which has the sidebar in it).
    const measure = () => { setBoardW(el.clientWidth); const r = el.getBoundingClientRect(); setMid(r.left + r.width / 2); };
    const ro = new ResizeObserver(measure);
    ro.observe(el); // it reports the size once at the start, too
    window.addEventListener('resize', measure);
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); };
  }, []);

  // Saved a moment after the last stroke, and on leaving the board.
  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    const s = pending.current; pending.current = null;
    if (s) void store.save(path, s).then(res => { if (!res.ok) toast.error(res.error); });
  };
  const change = (next: Mark[], before: Mark[]) => {
    setStrokes(next);
    setPicked(new Set());
    setPast(p => [...p.slice(-59), before]);
    setFuture([]);
    pending.current = next;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 700);
  };
  const removePicked = () => { if (picked.size) change(strokes.filter((_, i) => !picked.has(i)), strokes); };
  useEffect(() => () => flush(), []); // eslint-disable-line react-hooks/exhaustive-deps

  const undo = () => {
    if (!past.length) return;
    const prev = past[past.length - 1];
    setPast(p => p.slice(0, -1)); setFuture(f => [...f, strokes]); setStrokes(prev); setPicked(new Set());
    pending.current = prev; if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(flush, 700);
  };
  const redo = () => {
    if (!future.length) return;
    const next = future[future.length - 1];
    setFuture(f => f.slice(0, -1)); setPast(p => [...p, strokes]); setStrokes(next); setPicked(new Set());
    pending.current = next; if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(flush, 700);
  };

  useEffect(() => {
    if (!drawing) return;
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input, textarea, [contenteditable="true"]')) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && picked.size) { e.preventDefault(); removePicked(); }
      else if (e.key === 'Escape') { if (library) setLibrary(false); else if (borderOpen) setBorderOpen(false); else if (picked.size) setPicked(new Set()); else onDone(); }
      else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const at = (e: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left - o, y: e.clientY - r.top };
  };
  // Words are hit where they are drawn on the page; strokes, by their points.
  const labelsAt = (cx: number, cy: number) => new Set(Array.from(box.current?.parentElement?.querySelectorAll<HTMLElement>('[data-label]') ?? [])
    .filter(el => { const r = el.getBoundingClientRect(); return cx >= r.left - 4 && cx <= r.right + 4 && cy >= r.top - 4 && cy <= r.bottom + 4; })
    .map(el => Number(el.dataset.label)));
  const erase = (e: { clientX: number; clientY: number }) => {
    const { x, y } = at(e); const hit = labelsAt(e.clientX, e.clientY);
    setStrokes(ss => { const left = ss.filter((m, i) => (isBox(m) ? !hit.has(i) : !touches(m, x, y, width))); return left.length === ss.length ? ss : left; });
  };

  // Writing: the label being written is drawn as a box to type in; leaving it keeps it (or drops it when empty).
  useEffect(() => {
    const el = editor.current; if (!el || !editing) return;
    if (document.activeElement === el) return;
    el.textContent = editing.label.t;
    el.focus({ preventScroll: true });
    const r = document.createRange(); r.selectNodeContents(el); r.collapse(false);
    window.getSelection()?.removeAllRanges(); window.getSelection()?.addRange(r);
  }, [editing]);
  const commit = () => {
    const ed = editing; if (!ed) return;
    setEditing(null);
    const t = (editor.current?.innerText ?? ed.label.t).replace(/\n$/, '').slice(0, LABEL_LIMIT);
    const label = { ...ed.label, t };
    if (ed.index === null) { if (t.trim()) change([...strokes, label], strokes); return; }
    const was = strokes[ed.index] as Label;
    if (!t.trim()) change(strokes.filter((_, i) => i !== ed.index), strokes);
    else if (t !== was.t || label.c !== was.c || label.s !== was.s || label.b !== was.b || label.bs !== was.bs) change(strokes.map((m, i) => (i === ed.index ? label : m)), strokes);
  };
  const restyle = (p: Partial<Label>) => setEditing(ed => (ed ? { ...ed, label: { ...ed.label, ...p } } : ed));

  // In the words tool a label is dragged to move it, or clicked to write in it again.
  const labelDown = (e: RPointerEvent<HTMLDivElement>, index: number) => {
    if (!drawing || e.button !== 0) return;
    e.stopPropagation();
    if (tool === 'eraser') { change(strokes.filter((_, i) => i !== index), strokes); return; }
    if (tool !== 'select' && !(tool === 'text' && isLabel(strokes[index]))) return;
    if (tool === 'select') { grabMark(e, index); return; }
    e.currentTarget.setPointerCapture(e.pointerId);
    const l = strokes[index] as Label | Pic | Photo; const { x, y } = at(e);
    moving.current = { index, dx: x - l.x * width, dy: y - l.y, moved: false, before: strokes };
  };
  const labelMove = (e: RPointerEvent<HTMLDivElement>) => {
    if (dragging.current) { moveMark(e); return; }
    const m = moving.current; if (!m) return;
    const { x, y } = at(e);
    const nx = (x - m.dx) / width, ny = Math.max(0, y - m.dy);
    const l = strokes[m.index] as Label | Pic | Photo;
    if (!m.moved && Math.hypot(nx * width - l.x * width, ny - l.y) < 3) return;
    m.moved = true;
    setStrokes(ss => ss.map((mk, i) => (i === m.index ? { ...(mk as Label | Pic | Photo), x: onBoardX(nx), y: ny } : mk)));
  };
  const labelUp = (index: number) => {
    if (dragging.current) { dropMark(); return; }
    const m = moving.current; moving.current = null; if (!m) return;
    if (m.moved) { change(strokes, m.before); if (tool === 'select') setPicked(new Set([index])); }
    else if (tool === 'select') setPicked(new Set([index]));
    else { const l = strokes[index] as Label; setInk(l.c); setSize(l.s); setBorder(l.b ?? null); if (l.bs) setBorderStyle(l.bs); setEditing({ index, label: l }); }
  };

  const sizeDown = (e: RPointerEvent<HTMLSpanElement>, index: number) => {
    e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId);
    sizing.current = { index, x: e.clientX, z: (strokes[index] as Pic | Photo).z, before: strokes };
  };
  const sizeMove = (e: RPointerEvent<HTMLSpanElement>) => {
    const z = sizing.current; if (!z) return;
    const m = strokes[z.index] as Pic | Photo; const lim = isPic(m) ? PIC_SIZE : PHOTO_SIZE;
    const next = Math.round(Math.min(lim.max, Math.max(lim.min, z.z + e.clientX - z.x)));
    setStrokes(ss => ss.map((mk, i) => (i === z.index ? { ...(mk as Pic | Photo), z: next } : mk)));
  };
  const sizeUp = () => { const z = sizing.current; sizing.current = null; if (z) change(strokes, z.before); };

  // A new picture or image goes in the middle of what is in view, picked, ready to drag.
  const place = (m: Pic | Photo) => {
    const { x, y } = at({ clientX: window.innerWidth / 2, clientY: window.innerHeight / 2 });
    const h = isPic(m) ? m.z : m.z * m.r;
    const item = { ...m, x: onBoardX((x - m.z / 2) / width), y: Math.max(0, y - h / 2) };
    const next = [...strokes, item];
    change(next, strokes);
    setTool('select'); setPicked(new Set([next.length - 1]));
  };
  const addImage = async (file: File) => {
    if (!file.type.startsWith('image/')) return;
    setUploading(true);
    try {
      const blob = file.type === 'image/gif' ? file : await compressImage(file, 1600, 1600);
      const form = new FormData(); form.append('file', new File([blob], 'note.' + (blob.type.split('/')[1] || 'jpg'), { type: blob.type }));
      const res = await fetch('/api/upload/note-image', { method: 'POST', body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) { toast.error(data.error || 'Không chèn được ảnh.'); return; }
      const dims = await new Promise<{ w: number; h: number }>(ok => { const im = new Image(); im.onload = () => ok({ w: im.naturalWidth, h: im.naturalHeight }); im.onerror = () => ok({ w: 4, h: 3 }); im.src = data.url; });
      place({ u: data.url, x: 0, y: 0, z: Math.min(PHOTO_SIZE.usual, Math.max(PHOTO_SIZE.min, dims.w)), r: dims.h / dims.w });
      setLibrary(false);
    } catch { toast.error('Không chèn được ảnh.'); } finally { setUploading(false); }
  };
  // An image pasted while drawing goes on the board.
  useEffect(() => {
    if (!drawing || !photos) return;
    const paste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input, textarea, [contenteditable="true"], [contenteditable="plaintext-only"]')) return;
      const f = Array.from(e.clipboardData?.files ?? []).find(x => x.type.startsWith('image/'));
      if (f) { e.preventDefault(); void addImage(f); }
    };
    window.addEventListener('paste', paste);
    return () => window.removeEventListener('paste', paste);
  });

  /**
   * The marks in a box: a stroke when one of its points is in it (l, t, r, b: on the board), words and pictures when
   * their box meets it (cl, ct, cr, cb: in the window).
   */
  const marksIn = (l: number, t: number, r: number, b: number, cl: number, ct: number, cr: number, cb: number) => {
    const words = new Set(Array.from(box.current?.parentElement?.querySelectorAll<HTMLElement>('[data-label]') ?? [])
      .filter(el => { const q = el.getBoundingClientRect(); return q.right >= cl && q.left <= cr && q.bottom >= ct && q.top <= cb; })
      .map(el => Number(el.dataset.label)));
    const got = new Set<number>();
    strokes.forEach((m, i) => {
      if (isBox(m)) { if (words.has(i)) got.add(i); return; }
      const pts = markPoints(m, width);
      for (let k = 0; k < pts.length; k += 2) {
        const px = pts[k], py = pts[k + 1];
        if (px >= l && px <= r && py >= t && py <= b) { got.add(i); return; }
      }
    });
    return got;
  };

  // Off the pens, on the board as it is: a mark clicked is picked (Shift: one more), dragged moves with the others
  // picked; Delete takes them away. A box dragged over the board picks them too, with the notes.
  const dragging = useRef<{ x: number; y: number; dx: number; dy: number; moved: boolean; before: Mark[]; set: Set<number> } | null>(null);
  /** A step of the drag to the picked notes, which go along. */
  const nudgeNotes = (step: Omit<GroupNudge, 'from'>) => window.dispatchEvent(new CustomEvent<GroupNudge>(GROUP_NUDGE_EVENT, { detail: { from: 'marks', ...step } }));
  const shifted = (ms: Mark[], set: Set<number>, dx: number, dy: number) => ms.map((m, i) => {
    if (!set.has(i)) return m;
    if (isStroke(m)) return { ...m, p: m.p.map((v, k) => (k % 2 ? Math.max(0, v + dy) : v + dx / width)) };
    return { ...m, x: onBoardX(m.x + dx / width), y: Math.max(0, m.y + dy) };
  });
  // Off the pens, or with the picking tool: a mark dragged, and the others picked with it (the picked notes too).
  const grabMark = (e: RPointerEvent<Element>, i: number) => {
    if ((drawing && tool !== 'select') || e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const set = picked.has(i) ? picked : new Set(e.shiftKey ? [...picked, i] : [i]);
    setPicked(set);
    dragging.current = { x: e.clientX, y: e.clientY, dx: 0, dy: 0, moved: false, before: strokes, set };
  };
  const moveMark = (e: RPointerEvent<Element>) => {
    const d = dragging.current; if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 3) return;
    d.moved = true;
    setStrokes(shifted(d.before, d.set, dx, dy));
    nudgeNotes({ dx: dx - d.dx, dy: dy - d.dy });
    d.dx = dx; d.dy = dy;
  };
  const dropMark = () => {
    const d = dragging.current; dragging.current = null;
    if (!d?.moved) return;
    change(strokes, d.before);
    setPicked(d.set);
    nudgeNotes({ dx: 0, dy: 0, done: true });
  };
  // The notes tell how many marks are picked; and when picked notes are dragged, the picked marks go along.
  useEffect(() => { window.dispatchEvent(new CustomEvent(MARKS_PICKED_EVENT, { detail: picked.size })); }, [picked]);
  const nudgedFrom = useRef<Mark[] | null>(null);
  const latestMarks = useRef({ strokes, picked, shifted, change });
  useEffect(() => { latestMarks.current = { strokes, picked, shifted, change }; });
  useEffect(() => {
    const nudge = (e: Event) => {
      const d = (e as CustomEvent<GroupNudge>).detail;
      const { strokes: ss, picked: set, shifted: shift, change: keep } = latestMarks.current;
      if (d.from !== 'notes' || !set.size) return;
      if (d.done) { if (nudgedFrom.current) keep(ss, nudgedFrom.current); nudgedFrom.current = null; setPicked(set); return; }
      nudgedFrom.current ??= ss;
      setStrokes(now => shift(now, set, d.dx, d.dy));
    };
    window.addEventListener(GROUP_NUDGE_EVENT, nudge);
    return () => window.removeEventListener(GROUP_NUDGE_EVENT, nudge);
  }, []);
  const undoLatest = useRef(undo);
  useEffect(() => { undoLatest.current = undo; });
  const deletePicked = () => {
    const n = picked.size; if (!n) return;
    removePicked();
    toast(`Đã xoá ${n} hình vẽ`, { action: { label: 'Hoàn tác', onClick: () => undoLatest.current() } });
  };
  useEffect(() => {
    if (drawing) return;
    const pick = (e: Event) => {
      const d = (e as CustomEvent<MarqueeDetail>).detail;
      const r = box.current?.getBoundingClientRect(); if (!r) return;
      const got = marksIn(d.l - r.left - o, d.t - r.top, d.r - r.left - o, d.b - r.top, d.l, d.t, d.r, d.b);
      setPicked(was => new Set(d.add ? [...was, ...got] : got));
    };
    window.addEventListener(MARQUEE_EVENT, pick);
    return () => window.removeEventListener(MARQUEE_EVENT, pick);
  });
  useEffect(() => {
    if (drawing || !picked.size) return;
    // A press anywhere but a mark, its bar or a note picked with them (dragged, it takes them along) lets them go
    // (with Shift, it may be the start of a box adding to them).
    const away = (e: PointerEvent) => {
      if (e.shiftKey || e.metaKey || e.ctrlKey || (e.target as Element).closest?.('[data-draw-mark], [data-draw-ui], [data-sticky-id][data-picked]')) return;
      setPicked(new Set());
    };
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input, textarea, [contenteditable="true"], [contenteditable="plaintext-only"]')) return;
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deletePicked(); }
      else if (e.key === 'Escape') setPicked(new Set());
    };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', key); };
  });

  const down = (e: RPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 || !width) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { x, y } = at(e);
    if (editing) { editor.current?.blur(); return; } // a click away from the words ends them
    if (tool === 'select') { setArea({ x0: x, y0: y, x1: x, y1: y, cx0: e.clientX, cy0: e.clientY }); setPicked(new Set()); return; }
    if (tool === 'eraser') { erasing.current = strokes; erase(e); return; }
    if (tool === 'text') { e.preventDefault(); setEditing({ index: null, label: { c: ink, s: size, x: x / width, y: Math.max(0, y - size * 0.7), t: '', ...(border && { b: border, bs: borderStyle }) } }); return; }
    if (strokes.length >= DRAW_LIMITS.strokes) { toast.error('Bảng này đã vẽ kín rồi: tẩy bớt nét cũ nhé.'); return; }
    // A shape is dragged out from one corner to the other: its two points, the second following the pointer.
    const s: Stroke = tool === 'marker' ? { c: marker, w: MARKER_WIDTH, h: true, p: [x / width, y] }
      : tool === 'shape' ? { c: ink, w: thick, g: shape, ...(fill && hasInside(shape) && { f: true as const }), p: [x / width, y, x / width, y] }
      : { c: ink, w: thick, p: [x / width, y] };
    live.current = s; setCurrent({ ...s });
  };
  const move = (e: RPointerEvent<SVGSVGElement>) => {
    if (erasing.current) { erase(e); return; }
    if (area) { const { x, y } = at(e); setArea(a => (a ? { ...a, x1: x, y1: y } : a)); return; }
    const s = live.current; if (!s) return;
    if (s.g) {
      let { x, y } = at(e);
      // With Shift, as wide as it is tall (a square, a circle), or a line straight across, down or at 45°.
      if (e.shiftKey) {
        const x0 = s.p[0] * width, y0 = s.p[1], dx = x - x0, dy = y - y0;
        if (s.g === 'line' || s.g === 'arrow') {
          const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4), len = Math.hypot(dx, dy);
          x = x0 + len * Math.cos(a); y = y0 + len * Math.sin(a);
        } else { const k = Math.max(Math.abs(dx), Math.abs(dy)); x = x0 + Math.sign(dx || 1) * k; y = y0 + Math.sign(dy || 1) * k; }
      }
      s.p = [s.p[0], s.p[1], x / width, Math.max(0, y)];
      setCurrent({ ...s, p: [...s.p] });
      return;
    }
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
    for (const ev of events.length ? events : [e.nativeEvent]) {
      const { x, y } = at(ev);
      const lx = s.p[s.p.length - 2] * width, ly = s.p[s.p.length - 1];
      if (Math.hypot(x - lx, y - ly) < 1.5 || s.p.length >= DRAW_LIMITS.points * 2) continue;
      s.p.push(x / width, y);
    }
    setCurrent({ ...s, p: [...s.p] });
  };
  const up = (e?: RPointerEvent<SVGSVGElement>) => {
    if (area) {
      // A stroke is picked when one of its points is in the box; words, when their box meets it.
      const l = Math.min(area.x0, area.x1), r = Math.max(area.x0, area.x1), t = Math.min(area.y0, area.y1), b = Math.max(area.y0, area.y1);
      const cl = Math.min(area.cx0, e?.clientX ?? area.cx0), cr = Math.max(area.cx0, e?.clientX ?? area.cx0);
      const ct = Math.min(area.cy0, e?.clientY ?? area.cy0), cb = Math.max(area.cy0, e?.clientY ?? area.cy0);
      // The notes in the box (or under the click) are picked with the marks.
      const notesIn: MarqueeDetail = { l: cl, t: ct, r: cr, b: cb, add: false };
      window.dispatchEvent(new CustomEvent(NOTES_PICK_EVENT, { detail: notesIn }));
      // A click, not a box: the mark under the pointer (the one drawn last, on top), as the eraser would find it.
      if (r - l < 4 && b - t < 4) {
        const hit = labelsAt(area.cx0, area.cy0);
        const got = new Set<number>();
        for (let i = strokes.length - 1; i >= 0; i--) {
          const m = strokes[i];
          if (isBox(m) ? hit.has(i) : touches(m, area.x0, area.y0, width)) { got.add(i); break; }
        }
        setArea(null); setPicked(got);
        return;
      }
      setArea(null); setPicked(marksIn(l, t, r, b, cl, ct, cr, cb));
      return;
    }
    if (erasing.current) {
      const before = erasing.current; erasing.current = null;
      if (strokes.length !== before.length) change(strokes, before);
      return;
    }
    const s = live.current; if (!s) return;
    live.current = null; setCurrent(null);
    // A click with the shapes, not a drag: nothing drawn.
    if (s.g && Math.hypot((s.p[2] - s.p[0]) * width, s.p[3] - s.p[1]) < 6) return;
    change([...strokes, s], strokes);
  };

  const draw = (s: Stroke, i: number | string) => (
    <path key={i} d={markPath(s, width)} fill={s.f ? inkOf(s.c) : 'none'} fillOpacity={s.f ? 0.18 : undefined} strokeLinecap="round" strokeLinejoin="round" strokeWidth={s.w}
      stroke={inkOf(s.c)} opacity={s.h ? 0.38 : 0.92}
      style={s.h ? { mixBlendMode: 'multiply' } : undefined} />
  );

  const toolBtn = (k: Tool, Icon: typeof PenLine, name: string) => (
    <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => { if (editing) editor.current?.blur(); setTool(k); setPicked(new Set()); }} aria-pressed={tool === k} title={name} aria-label={name}
      className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${tool === k ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900' : 'text-zinc-600 hover:bg-black/[0.06] dark:text-zinc-300 dark:hover:bg-white/10'}`}>
      <Icon size={17} />
    </button>
  );

  return (
    <>
      <svg ref={box} aria-hidden={!drawing} aria-label={drawing ? 'Vùng vẽ' : undefined}
        className={`absolute inset-0 h-full w-full ${drawing ? 'z-[92] cursor-crosshair touch-none' : 'pointer-events-none z-[1]'} ${drawing && tool === 'eraser' ? '!cursor-cell' : ''}`}
        onPointerDown={drawing ? down : undefined} onPointerMove={drawing ? move : undefined} onPointerUp={drawing ? up : undefined} onPointerCancel={drawing ? up : undefined}>
        <g transform={`translate(${o} 0)`}>
        {width > 0 && strokes.map((m, i) => (!isStroke(m) || !picked.has(i) ? null : (
          <path key={`pick${i}`} d={markPath(m, width)} fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth={m.w + 10} stroke="#3b82f6" opacity={0.28} />
        )))}
        {width > 0 && strokes.map((m, i) => (isStroke(m) ? draw(m, i) : null))}
        {/* Off the pens: a wide, unseen line over each stroke, to click and drag it by. */}
        {(!drawing || tool === 'select') && width > 0 && strokes.map((m, i) => (!isStroke(m) ? null : (
          <path key={`hit${i}`} d={markPath(m, width)} fill="none" stroke="transparent" strokeWidth={m.w + 12} strokeLinecap="round" strokeLinejoin="round"
            data-draw-mark className={`cursor-move ${picked.has(i) ? 'touch-none' : ''}`} style={{ pointerEvents: 'stroke' }}
            onPointerDown={e => grabMark(e, i)} onPointerMove={moveMark} onPointerUp={dropMark} onPointerCancel={dropMark} />
        )))}
        {area && (
          <rect x={Math.min(area.x0, area.x1)} y={Math.min(area.y0, area.y1)} width={Math.abs(area.x1 - area.x0)} height={Math.abs(area.y1 - area.y0)}
            fill="rgb(59 130 246 / 0.08)" stroke="#3b82f6" strokeWidth={1.5} strokeDasharray="6 4" rx={4} />
        )}
        {width > 0 && current && draw(current, 'live')}
        </g>
      </svg>
      <div className={`pointer-events-none absolute inset-0 ${drawing ? 'z-[93]' : 'z-[1]'}`} aria-hidden={!drawing}>
        {width > 0 && strokes.map((m, i) => (!isPic(m) && !isPhoto(m) ? null : (
          <div key={i} data-label={i} data-draw-mark
            onPointerDown={e => (drawing ? labelDown(e, i) : grabMark(e, i))} onPointerMove={drawing ? labelMove : moveMark} onPointerUp={() => (drawing ? labelUp(i) : dropMark())} onPointerCancel={drawing ? undefined : dropMark}
            className={`group/box absolute ${!drawing ? `pointer-events-auto cursor-move select-none ${picked.has(i) ? 'touch-none' : ''}` : (tool === 'select' || tool === 'eraser') ? `pointer-events-auto touch-none select-none ${tool === 'select' ? 'cursor-move' : 'cursor-cell'}` : ''}`}
            style={{ left: o + m.x * width, top: m.y, width: m.z, ...(picked.has(i) && { outline: '2px dashed #3b82f6', outlineOffset: 4, borderRadius: 6 }) }}>
            {isPic(m) ? <PicArt k={m.k} c={m.c} size={m.z} />
              // eslint-disable-next-line @next/next/no-img-element -- the member's own image, any size, drawn as it was put
              : <img src={m.u} alt="" draggable={false} className="block w-full rounded-md shadow-[0_10px_24px_-14px_rgb(0_0_0/0.5)]" style={{ height: m.z * m.r }} />}
            {drawing && tool === 'select' && (
              <span onPointerDown={e => sizeDown(e, i)} onPointerMove={sizeMove} onPointerUp={sizeUp} onPointerCancel={sizeUp} title="Kéo để phóng to, thu nhỏ" role="separator" aria-label="Đổi cỡ hình"
                className={`absolute -bottom-3 -right-3 flex h-6 w-6 cursor-nwse-resize items-center justify-center transition ${picked.has(i) ? 'opacity-100' : 'opacity-0 group-hover/box:opacity-100'}`}>
                <span className="h-4 w-4 rounded-full border-2 border-white bg-blue-500 shadow" />
              </span>
            )}
          </div>
        )))}
        {width > 0 && strokes.map((m, i) => (!isLabel(m) || editing?.index === i ? null : (
          <div key={i} data-label={i} data-draw-mark
            onPointerDown={e => (drawing ? labelDown(e, i) : grabMark(e, i))} onPointerMove={drawing ? labelMove : moveMark} onPointerUp={() => (drawing ? labelUp(i) : dropMark())} onPointerCancel={drawing ? undefined : dropMark}
            className={`note-hand absolute whitespace-pre leading-[1.15] ${!drawing ? `pointer-events-auto cursor-move select-none ${picked.has(i) ? 'touch-none' : ''}` : (tool === 'text' || tool === 'eraser') ? `pointer-events-auto touch-none select-none ${tool === 'text' ? 'cursor-move' : 'cursor-cell'} rounded-md hover:outline hover:outline-1 hover:outline-dashed hover:outline-current/40` : ''}`}
            style={{ left: o + m.x * width, top: m.y, fontSize: m.s, color: inkOf(m.c), ...framed(m), ...(picked.has(i) && { boxShadow: '0 0 0 3px rgb(59 130 246 / 0.45)', borderRadius: framed(m).borderRadius ?? 6, background: 'rgb(59 130 246 / 0.08)' }) }}>{m.t}</div>
        )))}
        {editing && width > 0 && (
          <div ref={editor} contentEditable="plaintext-only" suppressContentEditableWarning role="textbox" aria-label="Chữ trên bảng" data-placeholder="Gõ chữ…"
            onBlur={commit} onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); editor.current?.blur(); } }}
            className="note-hand rich-text pointer-events-auto absolute min-w-[3ch] whitespace-pre rounded-md leading-[1.15] outline outline-2 outline-dashed outline-offset-4 outline-current/50"
            style={{ left: o + editing.label.x * width, top: editing.label.y, fontSize: editing.label.s, color: inkOf(editing.label.c), cursor: 'text', ...framed(editing.label) }} />
        )}
      </div>
      {inBrowser && !drawing && picked.size > 0 && createPortal(
        <div role="toolbar" aria-label={`${picked.size} hình vẽ đã chọn`} data-draw-ui data-no-marquee
          style={mid === null ? undefined : { left: mid }}
          className="sticky-note-in fixed bottom-24 left-1/2 z-[121] flex -translate-x-1/2 items-center gap-1 rounded-2xl bg-white p-1.5 pl-3 text-zinc-800 shadow-[0_18px_40px_-16px_rgb(0_0_0/0.45)] ring-1 ring-black/10 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-white/10">
          <span className="note-hand mr-1 whitespace-nowrap text-[16px]">✏️ {picked.size} hình vẽ</span>
          <button type="button" onClick={deletePicked} title="Xoá (Delete)"
            className="flex h-8 items-center gap-1.5 rounded-xl bg-rose-500 px-3 text-[12.5px] font-semibold text-white transition hover:bg-rose-600"><Trash2 size={14} />Xoá</button>
          <button type="button" onClick={() => setPicked(new Set())} title="Bỏ chọn (Esc)" aria-label="Bỏ chọn"
            className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-600 transition hover:bg-black/[0.06] dark:text-zinc-300 dark:hover:bg-white/10"><X size={15} /></button>
        </div>,
        document.body,
      )}
      {inBrowser && drawing && createPortal(
        <div role="toolbar" aria-label="Bút vẽ" data-draw-tools onMouseDown={e => { if ((e.target as HTMLElement).closest('button')) e.preventDefault(); }}
          style={mid === null ? undefined : { left: mid }}
          className="sticky-note-in fixed bottom-6 left-1/2 z-[130] flex -translate-x-1/2 items-center gap-1 rounded-2xl bg-white/95 p-1.5 shadow-[0_18px_40px_-16px_rgb(0_0_0/0.45)] ring-1 ring-black/10 backdrop-blur dark:bg-zinc-900/95 dark:ring-white/10">
          {toolBtn('pen', PenLine, 'Bút')}
          {toolBtn('marker', Highlighter, 'Bút dạ quang')}
          <div ref={shapesBox} className="relative">
            {/* Its button shows the shape picked; a click picks the tool and opens the shapes over it. */}
            <button type="button" onMouseDown={e => e.preventDefault()} aria-pressed={tool === 'shape'} aria-expanded={shapesOpen} title="Hình khối" aria-label="Hình khối"
              onClick={() => { if (editing) editor.current?.blur(); setTool('shape'); setPicked(new Set()); setShapesOpen(o => !o); }}
              className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${tool === 'shape' ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900' : 'text-zinc-600 hover:bg-black/[0.06] dark:text-zinc-300 dark:hover:bg-white/10'}`}>
              {(() => { const Icon = tool === 'shape' ? SHAPE_ICONS[shape] : Pentagon; return <Icon size={17} />; })()}
            </button>
            {shapesOpen && (
              <div role="dialog" aria-label="Chọn hình"
                className="sticky-note-in absolute bottom-12 left-1/2 w-[248px] -translate-x-1/2 rounded-2xl bg-white p-3 text-zinc-800 shadow-[0_18px_40px_-16px_rgb(0_0_0/0.45)] ring-1 ring-black/10 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-white/10">
                <p className="mb-2 text-[11px] font-medium text-zinc-500">Hình khối</p>
                <div className="grid grid-cols-3 gap-1" role="radiogroup" aria-label="Hình">
                  {SHAPES.map(g => {
                    const Icon = SHAPE_ICONS[g.key];
                    return (
                      <button key={g.key} type="button" role="radio" aria-checked={shape === g.key} aria-label={g.name} title={g.name}
                        onClick={() => { setShape(g.key); setShapesOpen(false); }}
                        className={`flex flex-col items-center gap-1 rounded-xl py-2 text-[11px] transition ${shape === g.key ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900' : 'text-zinc-700 hover:bg-black/[0.05] dark:text-zinc-200 dark:hover:bg-white/10'}`}>
                        <Icon size={22} strokeWidth={1.8} />{g.short}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-2 flex items-center gap-1 px-2" role="radiogroup" aria-label="Độ dày nét hình">
                  <span className="flex-1 text-[12.5px]">Nét</span>
                  {DRAW_WIDTHS.map(w => (
                    <button key={w.key} type="button" role="radio" aria-checked={thick === w.key} aria-label={`Nét ${w.name}`} title={`Nét ${w.name}`} onClick={() => setThick(w.key)}
                      className={`flex h-8 w-9 items-center justify-center rounded-lg transition ${thick === w.key ? 'bg-black/[0.07] dark:bg-white/15' : 'hover:bg-black/[0.04] dark:hover:bg-white/10'}`}>
                      <span className="w-5 rounded-full bg-zinc-800 dark:bg-zinc-200" style={{ height: w.key }} />
                    </button>
                  ))}
                </div>
                <button type="button" role="switch" aria-checked={fill} onClick={() => setFill(f => !f)} disabled={!hasInside(shape)} aria-label="Tô màu bên trong"
                  className="mt-2 flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left text-[12.5px] transition hover:bg-black/[0.04] disabled:opacity-40 dark:hover:bg-white/10">
                  <PaintBucket size={16} style={{ color: inkOf(ink) }} />
                  <span className="flex-1">Tô màu bên trong</span>
                  <span className={`relative h-5 w-9 rounded-full transition ${fill ? 'bg-zinc-900 dark:bg-white' : 'bg-zinc-300 dark:bg-zinc-600'}`}>
                    <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all dark:bg-zinc-900 ${fill ? 'left-[18px]' : 'left-0.5'}`} />
                  </span>
                </button>
                <p className="mt-1 px-2 text-[11px] leading-snug text-zinc-500">Kéo trên bảng để vẽ. Giữ <kbd className="font-sans font-semibold">Shift</kbd> cho hình vuông, tròn đều, đường thẳng góc.</p>
              </div>
            )}
          </div>
          {toolBtn('text', Type, 'Chữ (bấm vào nền để viết)')}
          {toolBtn('eraser', Eraser, 'Tẩy (chạm vào nét để xoá)')}
          {toolBtn('select', SquareDashedMousePointer, 'Chọn & kéo (kéo một vùng để chọn nhiều, kéo hình để dời)')}
          <div ref={libraryBox} className="relative">
            <button type="button" onClick={() => setLibrary(o => !o)} aria-expanded={library} title="Thư viện hình & ảnh" aria-label="Thư viện hình và ảnh"
              className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${library ? 'bg-black/[0.07] text-zinc-900 dark:bg-white/15 dark:text-white' : 'text-zinc-600 hover:bg-black/[0.06] dark:text-zinc-300 dark:hover:bg-white/10'}`}>
              {uploading ? <Loader2 size={17} className="animate-spin" /> : <Shapes size={17} />}
            </button>
            {library && (
              <div role="dialog" aria-label="Thư viện hình"
                className="sticky-note-in absolute bottom-12 left-1/2 w-[360px] -translate-x-1/2 rounded-2xl bg-white p-3 text-zinc-800 shadow-[0_18px_40px_-16px_rgb(0_0_0/0.45)] ring-1 ring-black/10 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-white/10">
                {photos && <>
                <button type="button" onClick={() => fileInput.current?.click()} disabled={uploading}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-black/15 py-2.5 text-[13px] font-medium text-zinc-600 transition hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-50 dark:border-white/15 dark:text-zinc-300 dark:hover:bg-blue-500/10">
                  {uploading ? <Loader2 size={16} className="animate-spin" /> : <ImagePlus size={16} />}{uploading ? 'Đang tải ảnh lên…' : 'Chèn ảnh từ máy'}
                  <span className="text-[11px] font-normal text-zinc-400">hoặc dán ⌘V</span>
                </button>
                <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden
                  onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void addImage(f); }} />
                </>}
                <div className="mt-3 flex items-center gap-1.5" role="radiogroup" aria-label="Màu hình">
                  <span className="mr-1 text-[11px] font-medium text-zinc-500">Màu</span>
                  <button type="button" role="radio" aria-checked={picInk === null} onClick={() => setPicInk(null)} title="Màu tự nhiên"
                    className={`h-6 rounded-full px-2 text-[11px] font-medium ring-1 ring-black/10 transition dark:ring-white/15 ${picInk === null ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900' : 'hover:bg-black/[0.04]'}`}>Tự nhiên</button>
                  {DRAW_INKS.map(c => (
                    <button key={c.key} type="button" role="radio" aria-checked={picInk === c.key} aria-label={`Hình màu ${c.name}`} title={c.name} onClick={() => setPicInk(c.key)}
                      className={`h-5 w-5 rounded-full transition hover:scale-110 ${picInk === c.key ? 'ring-2 ring-zinc-900 ring-offset-2 ring-offset-white dark:ring-white dark:ring-offset-zinc-900' : ''}`}
                      style={{ background: inkOf(c.key) }} />
                  ))}
                </div>
                <div className="mt-2 max-h-[300px] overflow-y-auto pr-1">
                  {STICKER_GROUPS.map(g => (
                    <div key={g.key}>
                      <p className="mb-1 mt-2 text-[11px] font-medium text-zinc-500">{g.name}</p>
                      <div className="grid grid-cols-6 gap-1">
                        {STICKERS.filter(st => st.group === g.key).map(st => (
                          <button key={st.key} type="button" title={st.name} aria-label={`Chèn hình ${st.name}`}
                            onClick={() => { place({ k: st.key, x: 0, y: 0, z: PIC_SIZE.usual, ...(picInk && { c: picInk }) }); setLibrary(false); }}
                            className="flex aspect-square items-center justify-center rounded-xl transition hover:scale-110 hover:bg-black/[0.04] dark:hover:bg-white/10">
                            <PicArt k={st.key} c={picInk ?? undefined} size={40} />
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          <span className="mx-1 h-6 w-px bg-black/10 dark:bg-white/15" aria-hidden />
          {tool === 'select' && (picked.size ? (
            <div className="flex items-center gap-1">
              <span className="px-1 text-[12.5px] font-medium text-zinc-700 dark:text-zinc-200">Đã chọn {picked.size}</span>
              <button type="button" onClick={removePicked} title="Xoá các mục đã chọn (Delete)"
                className="flex h-9 items-center gap-1.5 rounded-xl bg-rose-500 px-3 text-[12.5px] font-semibold text-white transition hover:bg-rose-600"><Trash2 size={15} />Xoá</button>
              <button type="button" onClick={() => setPicked(new Set())} title="Bỏ chọn (Esc)" aria-label="Bỏ chọn"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-600 transition hover:bg-black/[0.06] dark:text-zinc-300 dark:hover:bg-white/10"><X size={16} /></button>
            </div>
          ) : <span className="px-1 text-[12.5px] text-zinc-500">Kéo một vùng để chọn, kéo hình để dời</span>)}
          {tool !== 'eraser' && tool !== 'select' && (
            <div className="flex items-center gap-1" role="radiogroup" aria-label="Màu bút">
              {(tool === 'marker' ? DRAW_MARKERS : DRAW_INKS).map(c => {
                const on = (tool === 'marker' ? marker : ink) === c.key;
                return (
                  <button key={c.key} type="button" role="radio" aria-checked={on} aria-label={c.name} title={c.name}
                    onClick={() => (tool === 'marker' ? setMarker(c.key) : (setInk(c.key), restyle({ c: c.key })))}
                    className={`h-6 w-6 rounded-full transition hover:scale-110 ${on ? 'ring-2 ring-zinc-900 ring-offset-2 ring-offset-white dark:ring-white dark:ring-offset-zinc-900' : ''}`}
                    style={{ background: c.key === 'ink' ? 'var(--ui-ink, #27272a)' : c.hex, opacity: tool === 'marker' ? 0.75 : 1 }} />
                );
              })}
            </div>
          )}
          {tool === 'pen' && (
            <>
              <span className="mx-1 h-6 w-px bg-black/10 dark:bg-white/15" aria-hidden />
              <div className="flex items-center" role="radiogroup" aria-label="Độ dày nét">
                {DRAW_WIDTHS.map(w => (
                  <button key={w.key} type="button" role="radio" aria-checked={thick === w.key} aria-label={`Nét ${w.name}`} title={`Nét ${w.name}`} onClick={() => setThick(w.key)}
                    className={`flex h-9 w-8 items-center justify-center rounded-xl transition ${thick === w.key ? 'bg-black/[0.07] dark:bg-white/15' : 'hover:bg-black/[0.04] dark:hover:bg-white/10'}`}>
                    <span className="rounded-full bg-zinc-800 dark:bg-zinc-200" style={{ width: w.key + 3, height: w.key + 3 }} />
                  </button>
                ))}
              </div>
            </>
          )}
          {tool === 'text' && (
            <>
              <span className="mx-1 h-6 w-px bg-black/10 dark:bg-white/15" aria-hidden />
              <div className="flex items-center" role="radiogroup" aria-label="Cỡ chữ">
                {LABEL_SIZES.map((l, i) => (
                  <button key={l.key} type="button" role="radio" aria-checked={size === l.key} aria-label={`Chữ ${l.name}`} title={`Chữ ${l.name}`}
                    onClick={() => { setSize(l.key); restyle({ s: l.key }); }}
                    className={`flex h-9 w-8 items-end justify-center rounded-xl pb-2 font-serif font-bold leading-none text-zinc-700 transition dark:text-zinc-200 ${size === l.key ? 'bg-black/[0.07] dark:bg-white/15' : 'hover:bg-black/[0.04] dark:hover:bg-white/10'}`}>
                    <span style={{ fontSize: 11 + i * 4 }}>A</span>
                  </button>
                ))}
              </div>
              <span className="mx-1 h-6 w-px bg-black/10 dark:bg-white/15" aria-hidden />
              <div ref={borderBox} className="relative">
                <button type="button" onClick={() => setBorderOpen(o => !o)} aria-expanded={borderOpen} title="Viền chữ" aria-label="Viền chữ"
                  className={`flex h-9 items-center gap-1.5 rounded-xl px-2 text-[12.5px] font-medium text-zinc-700 transition dark:text-zinc-200 ${borderOpen ? 'bg-black/[0.07] dark:bg-white/15' : 'hover:bg-black/[0.04] dark:hover:bg-white/10'}`}>
                  <Square size={16} style={border ? { color: inkOf(border) } : { opacity: 0.45 }} strokeDasharray={border && borderStyle === 'dashed' ? '4 3' : undefined} />
                  Viền
                </button>
                {borderOpen && (
                  <div role="dialog" aria-label="Viền chữ"
                    className="sticky-note-in absolute bottom-12 left-1/2 w-[232px] -translate-x-1/2 rounded-2xl bg-white p-3 text-zinc-800 shadow-[0_18px_40px_-16px_rgb(0_0_0/0.45)] ring-1 ring-black/10 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-white/10">
                    <div className="flex items-center justify-between">
                      <p className="text-[12.5px] font-semibold">Viền chữ</p>
                      <button type="button" role="switch" aria-checked={!!border} aria-label="Hiện viền"
                        onClick={() => { const b = border ? null : ink; setBorder(b); restyle(b ? { b, bs: borderStyle } : { b: undefined, bs: undefined }); }}
                        className={`relative h-5 w-9 rounded-full transition ${border ? 'bg-zinc-900 dark:bg-white' : 'bg-black/15 dark:bg-white/20'}`}>
                        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all dark:bg-zinc-900 ${border ? 'left-[18px]' : 'left-0.5'}`} />
                      </button>
                    </div>
                    <div className={border ? '' : 'pointer-events-none opacity-35'}>
                      <p className="mb-1.5 mt-3 text-[11px] font-medium text-zinc-500">Màu viền</p>
                      <div className="flex gap-1.5" role="radiogroup" aria-label="Màu viền">
                        {DRAW_INKS.map(c => (
                          <button key={c.key} type="button" role="radio" aria-checked={border === c.key} aria-label={`Viền ${c.name}`} title={c.name}
                            onClick={() => { setBorder(c.key); restyle({ b: c.key, bs: borderStyle }); }}
                            className={`h-6 w-6 rounded-full transition hover:scale-110 ${border === c.key ? 'ring-2 ring-zinc-900 ring-offset-2 ring-offset-white dark:ring-white dark:ring-offset-zinc-900' : ''}`}
                            style={{ background: inkOf(c.key) }} />
                        ))}
                      </div>
                      <p className="mb-1.5 mt-3 text-[11px] font-medium text-zinc-500">Kiểu viền</p>
                      <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Kiểu viền">
                        {BORDER_STYLES.map(k => (
                          <button key={k.key} type="button" role="radio" aria-checked={borderStyle === k.key} aria-label={`Viền ${k.name}`}
                            onClick={() => { setBorderStyle(k.key); if (border) restyle({ b: border, bs: k.key }); }}
                            className={`flex flex-col items-center gap-1 rounded-xl px-1 pb-1.5 pt-2 text-[11px] ring-1 transition ${borderStyle === k.key ? 'bg-black/[0.05] font-semibold ring-zinc-900/50 dark:ring-white/50' : 'ring-black/10 hover:bg-black/[0.03] dark:ring-white/10'}`}>
                            <span className="h-4 w-8 border-2 border-current" style={{ borderRadius: k.key === 'box' ? 2 : k.key === 'dashed' ? 5 : 9, borderStyle: k.key === 'dashed' ? 'dashed' : 'solid' }} />
                            {k.name}
                          </button>
                        ))}
                      </div>
                    </div>
                    <p className="mt-3 border-t border-black/[0.06] pt-2 text-[11px] leading-snug text-zinc-500 dark:border-white/10">Áp cho chữ đang viết và các chữ viết sau. Bấm vào một dòng chữ để đổi viền của nó.</p>
                  </div>
                )}
              </div>
            </>
          )}
          {tool === 'eraser' && <span className="px-1 text-[12.5px] text-zinc-500">Chạm hoặc kéo qua nét để xoá</span>}
          <span className="mx-1 h-6 w-px bg-black/10 dark:bg-white/15" aria-hidden />
          <button type="button" onClick={undo} disabled={!past.length} title="Hoàn tác (⌘Z)" aria-label="Hoàn tác"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-600 transition hover:bg-black/[0.06] disabled:opacity-30 dark:text-zinc-300 dark:hover:bg-white/10"><Undo2 size={17} /></button>
          <button type="button" onClick={redo} disabled={!future.length} title="Làm lại (⌘⇧Z)" aria-label="Làm lại"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-600 transition hover:bg-black/[0.06] disabled:opacity-30 dark:text-zinc-300 dark:hover:bg-white/10"><Redo2 size={17} /></button>
          <button type="button" disabled={!strokes.length}
            onClick={() => (sure ? (change([], strokes), setSure(false)) : (setSure(true), setTimeout(() => setSure(false), 2500)))}
            title={sure ? 'Bấm lần nữa để xoá hết' : 'Xoá hết nét vẽ'} aria-label={sure ? 'Bấm lần nữa để xoá hết' : 'Xoá hết nét vẽ'}
            className={`flex h-9 items-center gap-1 rounded-xl px-2.5 transition disabled:opacity-30 ${sure ? 'bg-rose-500 text-white' : 'text-zinc-600 hover:bg-black/[0.06] dark:text-zinc-300 dark:hover:bg-white/10'}`}>
            <Trash2 size={16} />{sure && <span className="text-[12.5px] font-medium">Xoá hết?</span>}
          </button>
          <button type="button" onClick={onDone} title="Đóng Trang trí (Esc)"
            className="ml-1 flex h-9 items-center gap-1 rounded-xl bg-zinc-900 pl-2.5 pr-3.5 text-[13.5px] font-semibold text-white transition hover:bg-zinc-700 dark:bg-white dark:text-zinc-900">
            <X size={15} strokeWidth={2.4} />Đóng
          </button>
        </div>,
        document.body,
      )}
    </>
  );
}
