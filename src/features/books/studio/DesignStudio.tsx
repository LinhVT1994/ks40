'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  ArrowDown, ArrowLeft, ArrowLeftRight, ArrowRight, ArrowUp, BringToFront, Circle, Copy, Diamond, Eye, ImagePlus, Loader2, Minus, Plus,
  Redo2, Save, SendToBack, Sigma, Spline, Square, Trash2, Type, Undo2, Upload, X,
} from 'lucide-react';
import DesignedPage from '@/features/books/design/DesignedPage';
import { TEMPLATES, uid } from '@/features/books/design/templates';
import { isLatexPicture, PAGE_H, PAGE_W, type BookDesign, type ConnectorElement, type ConnectorEnd, type DesignElement, type DesignPage, type Fill, type ImageElement, type MathElement, type ShapeElement, type TextElement } from '@/features/books/design/types';
import { connectorPath, endTarget } from '@/features/books/design/connector';
import { renderLatexPictureAction, saveChapterDesignAction } from '@/features/books/actions/design';
import { LATEX_SAMPLES } from './latex-samples';

/**
 * The book studio: design a chapter page by page. Pages on the left, the page on a canvas in the middle (click to
 * pick, drag to move, handles to resize, snapping to the page's edges and centre), what is picked on the right.
 * Undo and redo, keyboard nudges, templates for new pages, pictures uploaded or linked. Saving checks the design as the
 * reader does and keeps the chapter's text in step with its pages.
 */

const SWATCHES = ['#ffffff', '#fffaf3', '#f5f5f7', '#1d1d1f', '#2b2d42', '#1b1b2f', '#ef476f', '#ff7a59', '#ffd166', '#06d6a0', '#118ab2', '#3a86ff', '#8338ec', '#e3f0ff', '#ece0ff', '#fff1c7'];
const SNAP = 6;
type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
type Pt = { x: number; y: number };

type Props = {
  bookId: string; bookTitle: string; bookSlug: string;
  chapter: { id: string; title: string; slug: string };
  initial: BookDesign | null;
};

export default function DesignStudio({ bookId, bookTitle, bookSlug, chapter, initial }: Props) {
  const [design, setDesign] = useState<BookDesign>(() => initial ?? { version: 1, pages: [TEMPLATES[1].make()] });
  const [pageIdx, setPageIdx] = useState(0);
  const [selId, setSelId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [picker, setPicker] = useState(false);
  const [guides, setGuides] = useState<{ x?: number; y?: number }>({});
  // The connect tool: off (null), waiting for a first end, or drawing from one towards the pointer.
  const [connect, setConnect] = useState<{ from: ConnectorEnd | null; live?: Pt } | null>(null);
  const [hoverTarget, setHoverTarget] = useState<string | null>(null);

  // History: a snapshot before each change; typing in a field joins one step until the field is left.
  const past = useRef<BookDesign[]>([]);
  const future = useRef<BookDesign[]>([]);
  const designRef = useRef(design);
  useEffect(() => { designRef.current = design; }, [design]);
  const checkpoint = useCallback(() => {
    past.current.push(designRef.current);
    if (past.current.length > 100) past.current.shift();
    future.current = [];
  }, []);
  const change = useCallback((fn: (d: BookDesign) => BookDesign, snapshot = true) => {
    if (snapshot) checkpoint();
    setDesign(d => fn(d));
    setDirty(true);
  }, [checkpoint]);
  const undo = useCallback(() => {
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(designRef.current);
    setDesign(prev); setDirty(true);
  }, []);
  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(designRef.current);
    setDesign(next); setDirty(true);
  }, []);

  const pages = design.pages;
  const idx = Math.min(pageIdx, pages.length - 1);
  const page = pages[idx];
  const sel = page.elements.find(e => e.id === selId) ?? null;

  const setPage = useCallback((fn: (p: DesignPage) => DesignPage, snapshot = true) => {
    change(d => ({ ...d, pages: d.pages.map((p, i) => (i === idx ? fn(p) : p)) }), snapshot);
  }, [change, idx]);
  const setEl = useCallback((id: string, patch: Partial<DesignElement>, snapshot = true) => {
    setPage(p => ({ ...p, elements: p.elements.map(e => (e.id === id ? ({ ...e, ...patch } as DesignElement) : e)) }), snapshot);
  }, [setPage]);

  // ── Saving ──
  const save = useCallback(async () => {
    setSaving(true);
    try {
      const r = await saveChapterDesignAction(chapter.id, designRef.current);
      if (r.success) {
        // The server compiles LaTeX drawings on saving: take their pictures, nothing else.
        const made = new Map<string, MathElement>();
        for (const p of (r.design as BookDesign | null)?.pages ?? []) for (const e of p.elements) if (e.type === 'math') made.set(e.id, e);
        if (made.size) setPics(made);
        setDirty(false);
        if (r.warnings?.length) r.warnings.forEach(w => toast.warning(w, { duration: 8000 }));
        else toast.success(`Đã lưu ${r.pages} trang`);
      }
      else toast.error(r.error);
    } catch { toast.error('Chưa lưu được, thử lại nhé.'); }
    finally { setSaving(false); }
  }, [chapter.id]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // ── LaTeX drawings ──
  /** Pictures the server made, put on their elements wherever they are, as they were drawn and not as an edit. */
  const setPics = useCallback((made: Map<string, { src?: string; key?: string; tex: string; h?: number }>) => {
    change(d => ({ ...d, pages: d.pages.map(p => ({ ...p, elements: p.elements.map(e => {
      const m = e.type === 'math' ? made.get(e.id) : undefined;
      return m && e.type === 'math' && m.tex === e.tex ? { ...e, src: m.src, key: m.key, h: m.h ?? e.h } : e;
    }) })) }), false);
  }, [change]);
  const [pic, setPic] = useState<{ id: string; busy: boolean; error?: string; line?: number } | null>(null);
  const renderPicture = useCallback(async (id: string) => {
    const el = designRef.current.pages.flatMap(p => p.elements).find(e => e.id === id);
    if (!el || el.type !== 'math') return;
    setPic({ id, busy: true });
    try {
      const r = await renderLatexPictureAction(el.tex);
      if (r.success) {
        // A new drawing takes its own shape; one already placed keeps its box.
        setPics(new Map([[id, { src: r.src, key: r.key, tex: el.tex, h: el.src ? undefined : Math.round(Math.min(PAGE_H, el.w * r.ratio)) }]]));
        setPic(null);
      } else setPic({ id, busy: false, error: r.error, line: 'line' in r ? r.line : undefined });
    } catch { setPic({ id, busy: false, error: 'Không dịch được. Thử lại sau.' }); }
  }, [setPics]);

  // ── Adding ──
  const add = useCallback((el: Omit<TextElement, 'id'> | Omit<ImageElement, 'id'> | Omit<ShapeElement, 'id'> | Omit<ConnectorElement, 'id'> | Omit<MathElement, 'id'>) => {
    const e = { ...el, id: uid() } as DesignElement;
    setPage(p => ({ ...p, elements: [...p.elements, e] }));
    setSelId(e.id);
    return e.id;
  }, [setPage]);
  const addMath = (tex: string) => {
    const picture = isLatexPicture(tex);
    const id = add(picture
      ? { type: 'math', x: 60, y: 260, w: 480, h: 300, tex }
      : { type: 'math', x: 80, y: 350, w: 440, h: 100, tex, size: 26 });
    if (picture) setTimeout(() => void renderPicture(id), 0);
  };
  const addText = () => add({ type: 'text', x: 80, y: 320, w: 440, h: 120, text: 'Chữ mới', font: 'serif', size: 28, weight: 700, color: '#1d1d1f' });
  const addShape = (shape: ShapeElement['shape']) => add(
    shape === 'line' ? { type: 'shape', shape, x: 200, y: 398, w: 200, h: 4, stroke: '#1d1d1f', strokeWidth: 4 }
    : shape === 'diamond' ? { type: 'shape', shape, x: 210, y: 330, w: 180, h: 140, fill: '#fff1c7', stroke: '#e0a800', strokeWidth: 2, text: 'Đúng không?', textSize: 15 }
    : { type: 'shape', shape, x: 200, y: 340, w: 200, h: shape === 'rect' ? 90 : 200, fill: '#e3f0ff', stroke: '#3a86ff', strokeWidth: 2, radius: shape === 'rect' ? 16 : undefined, text: 'Bước', textSize: 16 });

  const newConnector = useCallback((from: ConnectorEnd, to: ConnectorEnd) => {
    if (from.id && from.id === to.id) return;
    add({ type: 'connector', x: 0, y: 0, w: 1, h: 1, from, to, stroke: '#1d1d1f', strokeWidth: 2 });
    setConnect(null); setHoverTarget(null);
  }, [add]);

  /** A copy of the picked box beside or below it, joined to it by an arrow: a flowchart's next step. */
  const nextStep = (dir: 'right' | 'down') => {
    if (!sel || sel.type !== 'shape' || sel.shape === 'line') return;
    const gap = 70;
    const copy = { ...sel, id: uid(), x: dir === 'right' ? sel.x + sel.w + gap : sel.x, y: dir === 'down' ? sel.y + sel.h + gap : sel.y } as ShapeElement;
    const link: ConnectorElement = { id: uid(), type: 'connector', x: 0, y: 0, w: 1, h: 1, from: { id: sel.id, x: 0, y: 0 }, to: { id: copy.id, x: 0, y: 0 }, stroke: '#1d1d1f', strokeWidth: 2 };
    setPage(p => ({ ...p, elements: [...p.elements, copy, link] }));
    setSelId(copy.id);
  };
  /** A picture added at its own shape (as wide as 480, as tall as 640), centred on `at` or on the page. */
  const placeImage = async (src: string, at?: Pt) => {
    const size = await new Promise<{ w: number; h: number }>(resolve => {
      const img = new Image();
      img.onload = () => resolve({ w: img.naturalWidth || 4, h: img.naturalHeight || 3 });
      img.onerror = () => resolve({ w: 4, h: 3 });
      img.src = src;
    });
    let w = Math.min(480, Math.max(120, size.w)), h = (w * size.h) / size.w;
    if (h > 640) { h = 640; w = (h * size.w) / size.h; }
    const cx = at?.x ?? PAGE_W / 2, cy = at?.y ?? PAGE_H / 2;
    const x = Math.round(Math.min(PAGE_W - w, Math.max(0, cx - w / 2))), y = Math.round(Math.min(PAGE_H - h, Math.max(0, cy - h / 2)));
    add({ type: 'image', x, y, w: Math.round(w), h: Math.round(h), src, fit: 'cover', radius: 16 });
  };
  const addImage = (src: string) => { void placeImage(src); };

  const removeSel = useCallback(() => {
    if (!selId) return;
    // Lines joined to what goes go with it.
    setPage(p => ({ ...p, elements: p.elements.filter(e => e.id !== selId && !(e.type === 'connector' && (e.from.id === selId || e.to.id === selId))) }));
    setSelId(null);
  }, [selId, setPage]);
  const duplicateSel = useCallback(() => {
    if (!sel) return;
    const shift = (end: ConnectorEnd) => (end.id ? end : { x: end.x + 16, y: end.y + 16 });
    const copy = (sel.type === 'connector'
      ? { ...sel, id: uid(), from: shift(sel.from), to: shift(sel.to) }
      : { ...sel, id: uid(), x: sel.x + 16, y: sel.y + 16 }) as DesignElement;
    setPage(p => ({ ...p, elements: [...p.elements, copy] }));
    setSelId(copy.id);
  }, [sel, setPage]);
  const layer = (dir: 'up' | 'down') => {
    if (!sel) return;
    setPage(p => {
      const rest = p.elements.filter(e => e.id !== sel.id);
      return { ...p, elements: dir === 'up' ? [...rest, sel] : [sel, ...rest] };
    });
  };

  // ── Pages ──
  const addPage = (make: () => DesignPage) => {
    const np = make();
    change(d => ({ ...d, pages: [...d.pages.slice(0, idx + 1), np, ...d.pages.slice(idx + 1)] }));
    setPageIdx(idx + 1); setSelId(null); setPicker(false);
  };
  const movePage = (from: number, to: number) => {
    if (to < 0 || to >= pages.length) return;
    change(d => { const ps = [...d.pages]; const [p] = ps.splice(from, 1); ps.splice(to, 0, p); return { ...d, pages: ps }; });
    setPageIdx(to);
  };
  const duplicatePage = (i: number) => {
    const p = pages[i];
    const ids = new Map(p.elements.map(e => [e.id, uid()]));
    const remap = (end: ConnectorEnd) => (end.id && ids.has(end.id) ? { ...end, id: ids.get(end.id) } : end);
    const copy: DesignPage = { ...p, id: uid('p'), elements: p.elements.map(e => ({ ...e, id: ids.get(e.id)!, ...(e.type === 'connector' ? { from: remap(e.from), to: remap(e.to) } : {}) }) as DesignElement) };
    change(d => ({ ...d, pages: [...d.pages.slice(0, i + 1), copy, ...d.pages.slice(i + 1)] }));
    setPageIdx(i + 1); setSelId(null);
  };
  const deletePage = (i: number) => {
    if (pages.length <= 1) { toast.error('Chương cần ít nhất một trang.'); return; }
    change(d => ({ ...d, pages: d.pages.filter((_, j) => j !== i) }));
    setPageIdx(Math.max(0, i - 1)); setSelId(null);
  };

  // ── Canvas size: the page as large as the middle allows ──
  const stage = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.8);
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const fit = () => setScale(Math.max(0.3, Math.min((el.clientWidth - 64) / PAGE_W, (el.clientHeight - 64) / PAGE_H)));
    fit();
    const ro = new ResizeObserver(fit); ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ── Dragging and resizing, in page units, snapping to the page's edges, centre and margins ──
  const canvas = useRef<HTMLDivElement>(null);
  const toPage = (e: { clientX: number; clientY: number }): Pt => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: Math.round((e.clientX - r.left) / scale), y: Math.round((e.clientY - r.top) / scale) };
  };
  /** The topmost box under a point (connectors aside). */
  const elementAt = (pt: Pt, skip?: string) => [...page.elements].reverse().find(el =>
    el.type !== 'connector' && el.id !== skip && pt.x >= el.x && pt.x <= el.x + el.w && pt.y >= el.y && pt.y <= el.y + Math.max(el.h, 6));
  const drag = useRef<{
    id: string; mode: 'move' | Handle | 'from' | 'to'; sx: number; sy: number; box: { x: number; y: number; w: number; h: number }; moved: boolean;
    ends?: { from: ConnectorEnd; to: ConnectorEnd };
  } | null>(null);
  const connectDown = useRef<Pt | null>(null);
  const snapX = (vals: number[]) => {
    const targets = [0, 48, PAGE_W / 2, PAGE_W - 48, PAGE_W];
    for (const v of vals) for (const t of targets) if (Math.abs(v - t) < SNAP) return { d: t - v, at: t };
    return null;
  };
  const snapY = (vals: number[]) => {
    const targets = [0, 48, PAGE_H / 2, PAGE_H - 48, PAGE_H];
    for (const v of vals) for (const t of targets) if (Math.abs(v - t) < SNAP) return { d: t - v, at: t };
    return null;
  };
  /** With the connect tool, a press on a box or the page starts a line there, or ends the one being drawn. */
  const connectAt = (e: React.PointerEvent, el: DesignElement | undefined) => {
    e.stopPropagation(); e.preventDefault();
    const pt = toPage(e);
    const end: ConnectorEnd = el ? { id: el.id, x: pt.x, y: pt.y } : pt;
    if (connect?.from) { newConnector(connect.from, end); return; }
    setConnect({ from: end, live: pt });
    connectDown.current = pt;
    canvas.current?.setPointerCapture(e.pointerId);
  };
  const onPointerDown = (e: React.PointerEvent, el: DesignElement, mode: 'move' | Handle | 'from' | 'to') => {
    if (connect && mode === 'move' && el.type !== 'connector') { connectAt(e, el); return; }
    e.stopPropagation(); e.preventDefault();
    setSelId(el.id);
    drag.current = { id: el.id, mode, sx: e.clientX, sy: e.clientY, box: { x: el.x, y: el.y, w: el.w, h: el.h }, moved: false,
      ends: el.type === 'connector' ? { from: el.from, to: el.to } : undefined };
    (e.target as Element).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (connect?.from) {
      const pt = toPage(e);
      setConnect(c => (c ? { ...c, live: pt } : c));
      setHoverTarget(elementAt(pt, connect.from.id)?.id ?? null);
      return;
    }
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.sx) / scale, dy = (e.clientY - d.sy) / scale;
    if (!d.moved && Math.abs(dx) + Math.abs(dy) < 2) return;
    if (!d.moved) { checkpoint(); d.moved = true; }
    if (d.ends) {
      // A line: its ends are dragged one at a time, or the whole line when the ends are free.
      if (d.mode === 'from' || d.mode === 'to') {
        const pt = toPage(e);
        const other = d.mode === 'from' ? d.ends.to : d.ends.from;
        setHoverTarget(elementAt(pt, other.id)?.id ?? null);
        setEl(d.id, { [d.mode]: pt } as Partial<DesignElement>, false);
      } else {
        const shift = (end: ConnectorEnd) => (end.id ? end : { x: Math.round(end.x + dx), y: Math.round(end.y + dy) });
        setEl(d.id, { from: shift(d.ends.from), to: shift(d.ends.to) } as Partial<DesignElement>, false);
      }
      return;
    }
    let { x, y, w, h } = d.box;
    const g: { x?: number; y?: number } = {};
    if (d.mode === 'move') {
      x += dx; y += dy;
      if (!e.altKey) {
        const sx = snapX([x, x + w / 2, x + w]); if (sx) { x += sx.d; g.x = sx.at; }
        const sy = snapY([y, y + h / 2, y + h]); if (sy) { y += sy.d; g.y = sy.at; }
      }
    } else {
      if (d.mode.includes('e')) w = Math.max(8, w + dx);
      if (d.mode.includes('s')) h = Math.max(4, h + dy);
      if (d.mode.includes('w')) { const nw = Math.max(8, w - dx); x += w - nw; w = nw; }
      if (d.mode.includes('n')) { const nh = Math.max(4, h - dy); y += h - nh; h = nh; }
      if (e.shiftKey && d.mode.length === 2) { const r = d.box.w / d.box.h; if (w / h > r) w = h * r; else h = w / r; }
      if (!e.altKey) {
        if (d.mode.includes('e')) { const s = snapX([x + w]); if (s) { w += s.d; g.x = s.at; } }
        if (d.mode.includes('w')) { const s = snapX([x]); if (s) { x += s.d; w -= s.d; g.x = s.at; } }
        if (d.mode.includes('s')) { const s = snapY([y + h]); if (s) { h += s.d; g.y = s.at; } }
        if (d.mode.includes('n')) { const s = snapY([y]); if (s) { y += s.d; h -= s.d; g.y = s.at; } }
      }
    }
    setGuides(g);
    setEl(d.id, { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) }, false);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (connect?.from && connectDown.current) {
      // Pressed and dragged: the line ends where the pointer is let go. A plain click waits for a second click.
      const pt = toPage(e), down = connectDown.current;
      connectDown.current = null;
      if (Math.hypot(pt.x - down.x, pt.y - down.y) > 10) {
        const target = elementAt(pt, connect.from.id);
        newConnector(connect.from, target ? { id: target.id, x: pt.x, y: pt.y } : pt);
      }
      return;
    }
    const d = drag.current;
    if (d && (d.mode === 'from' || d.mode === 'to') && d.moved && hoverTarget) {
      const pt = toPage(e);
      setEl(d.id, { [d.mode]: { id: hoverTarget, x: pt.x, y: pt.y } } as Partial<DesignElement>, false);
    }
    drag.current = null; setGuides({}); setHoverTarget(null);
  };

  // ── Keys ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest?.('input, textarea, select, [contenteditable]');
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); save(); return; }
      if (typing) return;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
      if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateSel(); return; }
      if (e.key === 'Escape') { setSelId(null); setPicker(false); setConnect(null); setHoverTarget(null); return; }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selId) { e.preventDefault(); removeSel(); return; }
      if (sel && sel.type !== 'connector' && e.key.startsWith('Arrow')) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        setEl(sel.id, { x: sel.x + dx, y: sel.y + dy }, !e.repeat);
        return;
      }
      if (!sel && (e.key === 'PageDown' || e.key === 'ArrowDown')) setPageIdx(i => Math.min(pages.length - 1, i + 1));
      if (!sel && (e.key === 'PageUp' || e.key === 'ArrowUp')) setPageIdx(i => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [save, undo, redo, duplicateSel, removeSel, sel, selId, setEl, pages.length]);

  // ── Uploading a picture ──
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadTarget = useRef<(url: string) => void>(() => {});
  const [uploading, setUploading] = useState(false);
  const pickFile = (then: (url: string) => void) => { uploadTarget.current = then; fileInput.current?.click(); };
  /** Upload one picture; its link, or null (the error is shown). */
  const upload = useCallback(async (file: File): Promise<string | null> => {
    setUploading(true);
    try {
      const body = new FormData(); body.append('file', file);
      const res = await fetch('/api/upload', { method: 'POST', body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) throw new Error(data.error || 'Tải ảnh lên không được.');
      return data.url as string;
    } catch (err) { toast.error(err instanceof Error ? err.message : 'Tải ảnh lên không được.'); return null; }
    finally { setUploading(false); }
  }, []);
  const onFile = async (file: File | undefined) => {
    if (fileInput.current) fileInput.current.value = '';
    if (!file) return;
    const url = await upload(file);
    if (url) uploadTarget.current(url);
  };

  /** Pictures dropped or pasted: onto a picture, they replace it; elsewhere, each is added where it lands. */
  const insertFiles = useCallback(async (files: File[], at?: Pt) => {
    const images = files.filter(f => f.type.startsWith('image/')).slice(0, 8);
    if (!images.length) return false;
    const target = at ? elementAt(at) : sel ?? undefined;
    for (const [i, f] of images.entries()) {
      const url = await upload(f);
      if (!url) continue;
      if (i === 0 && target?.type === 'image') setEl(target.id, { src: url } as Partial<DesignElement>);
      else await placeImage(url, at ? { x: at.x + i * 24, y: at.y + i * 24 } : undefined);
    }
    return true;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- elementAt/placeImage read the page as it is now
  }, [upload, sel, setEl, page]);
  const [dropping, setDropping] = useState(false);
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault(); setDropping(false);
    const files = [...e.dataTransfer.files];
    if (files.length) { void insertFiles(files, toPage(e)); return; }
    const link = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
    if (/^https:\/\/\S+$/.test(link.trim())) void placeImage(link.trim(), toPage(e));
  };
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input, textarea, select, [contenteditable]')) return;
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.some(f => f.type.startsWith('image/'))) { e.preventDefault(); void insertFiles(files); return; }
      const t = e.clipboardData?.getData('text/plain')?.trim() ?? '';
      if (/^https:\/\/\S+\.(png|jpe?g|webp|gif|svg)(\?\S*)?$/i.test(t)) { e.preventDefault(); void placeImage(t); }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- placeImage reads the page as it is now
  }, [insertFiles, page]);
  const [imgMenu, setImgMenu] = useState(false);
  const [mathMenu, setMathMenu] = useState(false);
  const [imgLink, setImgLink] = useState('');

  const readHref = `/read/${bookSlug}/${chapter.slug}`;
  const thumbs = useMemo(() => pages.map(p => p), [pages]);

  return (
    <div className="fixed inset-0 z-[80] flex flex-col bg-[#f3f3f5] text-zinc-800 dark:bg-zinc-950 dark:text-zinc-100">
      <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={e => onFile(e.target.files?.[0])} />

      {/* Top bar */}
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-black/5 bg-white px-3 dark:border-white/10 dark:bg-zinc-900">
        <Link href={`/admin/books/${bookId}/chapters`} onClick={e => { if (dirty && !confirm('Bạn chưa lưu thay đổi. Vẫn rời đi?')) e.preventDefault(); }}
          className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-zinc-100 dark:hover:bg-white/10" title="Về danh sách chương"><ArrowLeft className="h-4 w-4" /></Link>
        <div className="min-w-0 mr-2">
          <p className="truncate text-[11px] uppercase tracking-wider text-zinc-500">{bookTitle} · Studio sách</p>
          <p className="truncate text-sm font-semibold">{chapter.title}</p>
        </div>
        <div className="mx-auto flex items-center gap-1 rounded-xl bg-zinc-100 p-1 dark:bg-white/5">
          <ToolBtn onClick={addText} title="Thêm chữ"><Type className="h-4 w-4" /><span>Chữ</span></ToolBtn>
          <div className="relative">
            <ToolBtn onClick={() => setImgMenu(v => !v)} title="Chèn ảnh" active={imgMenu}>
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}<span>Ảnh</span>
            </ToolBtn>
            {imgMenu && (
              <div className="absolute left-1/2 top-11 z-20 w-80 -translate-x-1/2 space-y-2.5 rounded-xl border border-black/5 bg-white p-3 text-[13px] shadow-xl dark:border-white/10 dark:bg-zinc-900">
                <button type="button" onClick={() => { setImgMenu(false); pickFile(addImage); }}
                  className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-zinc-900 font-medium text-white hover:bg-zinc-700 dark:bg-white dark:text-zinc-900">
                  <Upload className="h-4 w-4" />Tải ảnh từ máy
                </button>
                <form className="flex gap-1.5" onSubmit={e => {
                  e.preventDefault();
                  const v = imgLink.trim();
                  if (!/^(https:\/\/|\/)\S+$/.test(v)) { toast.error('Link ảnh cần bắt đầu bằng https://'); return; }
                  void placeImage(v); setImgLink(''); setImgMenu(false);
                }}>
                  <input className={inputCls} value={imgLink} onChange={e => setImgLink(e.target.value)} placeholder="Hoặc dán link ảnh https://…" />
                  <button type="submit" className="h-8 shrink-0 rounded-md bg-zinc-100 px-3 font-medium hover:bg-zinc-200 dark:bg-white/10">Chèn</button>
                </form>
                <p className="text-[11px] leading-snug text-zinc-500">Mẹo: kéo thả ảnh vào trang, hoặc sao chép ảnh rồi bấm ⌘V. Thả lên một ảnh có sẵn để thay ảnh đó.</p>
              </div>
            )}
          </div>
          <div className="relative">
            <ToolBtn onClick={() => setMathMenu(v => !v)} title="Công thức và hình LaTeX" active={mathMenu}><Sigma className="h-4 w-4" /><span>LaTeX</span></ToolBtn>
            {mathMenu && (
              <div className="absolute left-1/2 top-11 z-20 w-64 -translate-x-1/2 overflow-hidden rounded-xl border border-black/5 bg-white py-1 text-[13px] shadow-xl dark:border-white/10 dark:bg-zinc-900">
                {LATEX_SAMPLES.map(s => (
                  <button key={s.label} type="button" onClick={() => { setMathMenu(false); addMath(s.tex); }}
                    className="flex w-full flex-col px-3 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-white/10">
                    <span className="font-medium">{s.label}</span><span className="text-[11px] text-zinc-500">{s.hint}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <ToolBtn onClick={() => addShape('rect')} title="Hình chữ nhật"><Square className="h-4 w-4" /></ToolBtn>
          <ToolBtn onClick={() => addShape('circle')} title="Hình tròn"><Circle className="h-4 w-4" /></ToolBtn>
          <ToolBtn onClick={() => addShape('line')} title="Đường kẻ"><Minus className="h-4 w-4" /></ToolBtn>
          <span className="mx-0.5 h-5 w-px bg-zinc-300 dark:bg-white/15" />
          <ToolBtn onClick={() => addShape('diamond')} title="Hình thoi (điều kiện trong sơ đồ)"><Diamond className="h-4 w-4" /></ToolBtn>
          <ToolBtn onClick={() => { setConnect(c => (c ? null : { from: null })); setSelId(null); }} title="Nối hai hình bằng mũi tên" active={!!connect}>
            <Spline className="h-4 w-4" /><span>Nối</span>
          </ToolBtn>
        </div>
        <ToolBtn onClick={undo} title="Hoàn tác (⌘Z)" disabled={!past.current.length}><Undo2 className="h-4 w-4" /></ToolBtn>
        <ToolBtn onClick={redo} title="Làm lại (⇧⌘Z)" disabled={!future.current.length}><Redo2 className="h-4 w-4" /></ToolBtn>
        <a href={readHref} target="_blank" rel="noreferrer" title={dirty ? 'Lưu trước để xem bản mới nhất' : 'Xem như người đọc'}
          className="ml-1 inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-white/10"><Eye className="h-4 w-4" />Xem thử</a>
        <button type="button" onClick={save} disabled={saving}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-zinc-900 px-4 text-sm font-semibold text-white transition hover:bg-zinc-700 disabled:opacity-60 dark:bg-white dark:text-zinc-900">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{dirty ? 'Lưu' : 'Đã lưu'}
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Pages */}
        <aside className="flex w-44 shrink-0 flex-col border-r border-black/5 bg-white dark:border-white/10 dark:bg-zinc-900">
          <div className="flex-1 space-y-3 overflow-y-auto p-3">
            {thumbs.map((p, i) => (
              <div key={p.id} className="group relative">
                <button type="button" onClick={() => { setPageIdx(i); setSelId(null); }} aria-label={`Trang ${i + 1}`}
                  className={`block w-full overflow-hidden rounded-md ring-2 transition ${i === idx ? 'ring-[#3a86ff]' : 'ring-transparent hover:ring-zinc-300'}`}>
                  <DesignedPage page={p} className="pointer-events-none w-full" />
                </button>
                <span className="absolute left-1.5 top-1.5 rounded bg-black/55 px-1.5 text-[10px] font-semibold text-white">{i + 1}</span>
                <div className="absolute right-1 top-1 hidden flex-col gap-0.5 group-hover:flex">
                  <MiniBtn onClick={() => movePage(i, i - 1)} title="Lên"><ArrowUp className="h-3 w-3" /></MiniBtn>
                  <MiniBtn onClick={() => movePage(i, i + 1)} title="Xuống"><ArrowDown className="h-3 w-3" /></MiniBtn>
                  <MiniBtn onClick={() => duplicatePage(i)} title="Nhân bản"><Copy className="h-3 w-3" /></MiniBtn>
                  <MiniBtn onClick={() => deletePage(i)} title="Xoá trang"><Trash2 className="h-3 w-3" /></MiniBtn>
                </div>
              </div>
            ))}
          </div>
          <button type="button" onClick={() => setPicker(true)}
            className="m-3 inline-flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-zinc-300 py-2 text-sm font-medium text-zinc-600 hover:border-[#3a86ff] hover:text-[#3a86ff] dark:border-white/15 dark:text-zinc-300">
            <Plus className="h-4 w-4" />Trang mới
          </button>
        </aside>

        {/* Canvas */}
        <main ref={stage} className="relative flex min-w-0 flex-1 items-center justify-center overflow-hidden" onPointerDown={() => { setSelId(null); setImgMenu(false); }}>
          <div ref={canvas} className={`relative shadow-[0_20px_60px_-20px_rgba(0,0,0,0.35)] ${connect ? 'cursor-crosshair' : ''} ${dropping ? 'ring-4 ring-[#3a86ff]/60' : ''}`} style={{ width: PAGE_W * scale, height: PAGE_H * scale }}
            onDragOver={e => { if ([...e.dataTransfer.types].some(t => t === 'Files' || t === 'text/uri-list')) { e.preventDefault(); setDropping(true); } }}
            onDragLeave={e => { if (e.currentTarget === e.target) setDropping(false); }}
            onDrop={onDrop}
            onPointerDown={e => { if (connect) connectAt(e, undefined); }}
            onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
            <DesignedPage page={page} className="pointer-events-none absolute inset-0 w-full" />
            {/* Hit boxes, on top of the drawn page, in the same order */}
            <div className="absolute inset-0">
              {page.elements.filter(el => el.type !== 'connector').map(el => (
                <div key={el.id} onPointerDown={e => onPointerDown(e, el, 'move')}
                  onDoubleClick={() => { if (el.type === 'text') document.getElementById('studio-text')?.focus(); }}
                  className={`absolute ${connect ? 'cursor-crosshair' : 'cursor-move'} ${el.id === hoverTarget ? 'outline outline-2 outline-[#06d6a0]' : el.id === selId ? '' : 'hover:outline hover:outline-1 hover:outline-[#3a86ff]/60'}`}
                  style={{ left: el.x * scale, top: el.y * scale, width: el.w * scale, height: Math.max(el.h, 6) * scale, transform: el.rotate ? `rotate(${el.rotate}deg)` : undefined }} />
              ))}
              {/* Lines: a wide invisible stroke to pick them by, the picked one drawn over in blue with its two ends */}
              <svg viewBox={`0 0 ${PAGE_W} ${PAGE_H}`} className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
                {page.elements.map(el => {
                  if (el.type !== 'connector') return null;
                  const path = connectorPath(el, page.elements);
                  return (
                    <g key={el.id}>
                      <path d={path.d} fill="none" stroke="transparent" strokeWidth={14 / scale} className={connect ? '' : 'cursor-pointer'}
                        style={{ pointerEvents: connect ? 'none' : 'stroke' }} onPointerDown={e => onPointerDown(e, el, 'move')} />
                      {el.id === selId && <path d={path.d} fill="none" stroke="#3a86ff" strokeWidth={2 / scale} strokeDasharray={`${6 / scale} ${4 / scale}`} />}
                    </g>
                  );
                })}
                {connect?.from && connect.live && (() => {
                  const t = endTarget(connect.from, page.elements);
                  const a = t ? { x: t.x + t.w / 2, y: t.y + t.h / 2 } : connect.from;
                  return <line x1={a.x} y1={a.y} x2={connect.live.x} y2={connect.live.y} stroke="#06d6a0" strokeWidth={2 / scale} strokeDasharray={`${6 / scale} ${4 / scale}`} />;
                })()}
              </svg>
              {sel?.type === 'connector' && (() => {
                const path = connectorPath(sel, page.elements);
                return (['from', 'to'] as const).map(k => {
                  const pt = k === 'from' ? path.start : path.end;
                  return (
                    <span key={k} onPointerDown={e => onPointerDown(e, sel, k)} title="Kéo đầu này sang hình khác"
                      className={`absolute h-3.5 w-3.5 cursor-grab rounded-full border-2 border-[#3a86ff] ${(k === 'from' ? sel.from : sel.to).id ? 'bg-[#3a86ff]' : 'bg-white'}`}
                      style={{ left: pt.x * scale - 7, top: pt.y * scale - 7 }} />
                  );
                });
              })()}
              {sel && sel.type !== 'connector' && (
                <div className="pointer-events-none absolute outline outline-2 outline-[#3a86ff]"
                  style={{ left: sel.x * scale, top: sel.y * scale, width: sel.w * scale, height: Math.max(sel.h, 6) * scale, transform: sel.rotate ? `rotate(${sel.rotate}deg)` : undefined }}>
                  {(['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as Handle[]).map(hd => (
                    <span key={hd} onPointerDown={e => onPointerDown(e, sel, hd)}
                      className="pointer-events-auto absolute h-3 w-3 rounded-sm border-2 border-[#3a86ff] bg-white"
                      style={{
                        left: hd.includes('w') ? -6 : hd.includes('e') ? 'calc(100% - 6px)' : 'calc(50% - 6px)',
                        top: hd.includes('n') ? -6 : hd.includes('s') ? 'calc(100% - 6px)' : 'calc(50% - 6px)',
                        cursor: `${hd}-resize`,
                      }} />
                  ))}
                </div>
              )}
              {guides.x !== undefined && <div className="pointer-events-none absolute inset-y-0 w-px bg-[#ef476f]" style={{ left: guides.x * scale }} />}
              {guides.y !== undefined && <div className="pointer-events-none absolute inset-x-0 h-px bg-[#ef476f]" style={{ top: guides.y * scale }} />}
            </div>
          </div>
          <p className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 text-[11px] text-zinc-500">
            {connect
              ? (connect.from ? 'Bấm hoặc thả vào hình thứ hai (hay một chỗ trống) · Esc để huỷ' : 'Bấm vào hình bắt đầu, hoặc kéo từ hình này sang hình kia · Esc để huỷ')
              : `Trang ${idx + 1}/${pages.length} · Kéo để di chuyển · Giữ Alt để tắt hít · ⌘D nhân bản · Delete xoá`}
          </p>
        </main>

        {/* Properties */}
        <aside className="w-72 shrink-0 overflow-y-auto border-l border-black/5 bg-white p-4 text-sm dark:border-white/10 dark:bg-zinc-900">
          {sel ? (
            <ElementPanel key={sel.id} el={sel} onChange={(patch, snap) => setEl(sel.id, patch, snap)} checkpoint={checkpoint}
              onUpload={() => pickFile(url => setEl(sel.id, { src: url } as Partial<DesignElement>))} uploading={uploading}
              onDelete={removeSel} onDuplicate={duplicateSel} onLayer={layer} onNextStep={nextStep}
              pic={pic?.id === sel.id ? pic : null} onRenderPicture={() => void renderPicture(sel.id)} />
          ) : (
            <PagePanel page={page} index={idx} onChange={(bg, snap) => setPage(p => ({ ...p, bg }), snap)} checkpoint={checkpoint}
              onUpload={() => pickFile(url => setPage(p => ({ ...p, bg: { ...p.bg, image: { src: url, fit: 'cover' } } })))} uploading={uploading} />
          )}
        </aside>
      </div>

      {/* Template picker */}
      {picker && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/40 p-6" onClick={() => setPicker(false)}>
          <div className="max-h-full w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl dark:bg-zinc-900" onClick={e => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold">Chọn mẫu cho trang mới</h2>
              <button type="button" onClick={() => setPicker(false)} className="rounded-lg p-1.5 hover:bg-zinc-100 dark:hover:bg-white/10" aria-label="Đóng"><X className="h-4 w-4" /></button>
            </div>
            <div className="grid grid-cols-3 gap-4 sm:grid-cols-5">
              {TEMPLATES.map(t => (
                <TemplateCard key={t.id} label={t.label} make={t.make} onPick={() => addPage(t.make)} />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function TemplateCard({ label, make, onPick }: { label: string; make: () => DesignPage; onPick: () => void }) {
  const [preview] = useState(make);
  return (
    <button type="button" onClick={onPick} className="group text-left">
      <div className="overflow-hidden rounded-lg ring-1 ring-black/10 transition group-hover:ring-2 group-hover:ring-[#3a86ff]">
        <DesignedPage page={preview} className="pointer-events-none w-full" />
      </div>
      <p className="mt-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300">{label}</p>
    </button>
  );
}

// ── Small parts ──

function ToolBtn({ children, onClick, title, disabled, active }: { children: ReactNode; onClick: () => void; title: string; disabled?: boolean; active?: boolean }) {
  return (
    <button type="button" onClick={onClick} title={title} aria-label={title} disabled={disabled} aria-pressed={active}
      className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition disabled:opacity-35 ${active ? 'bg-[#3a86ff] text-white' : 'hover:bg-white dark:hover:bg-white/10'}`}>
      {children}
    </button>
  );
}
function MiniBtn({ children, onClick, title }: { children: ReactNode; onClick: () => void; title: string }) {
  return <button type="button" onClick={onClick} title={title} aria-label={title} className="flex h-5 w-5 items-center justify-center rounded bg-white/90 text-zinc-700 shadow ring-1 ring-black/10 hover:bg-white">{children}</button>;
}
function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="mb-5"><h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">{title}</h3><div className="space-y-2">{children}</div></section>;
}
function Row({ label, children }: { label: string; children: ReactNode }) {
  return <label className="flex items-center justify-between gap-3"><span className="text-zinc-600 dark:text-zinc-400">{label}</span>{children}</label>;
}
const inputCls = 'h-8 w-full rounded-md border border-zinc-200 bg-white px-2 text-[13px] outline-none focus:border-[#3a86ff] dark:border-white/10 dark:bg-zinc-800';

function NumberField({ value, onChange, onFocus, min, max, step = 1 }: { value: number | undefined; onChange: (v: number | undefined) => void; onFocus: () => void; min?: number; max?: number; step?: number }) {
  return <input type="number" className={`${inputCls} w-20`} value={value ?? ''} min={min} max={max} step={step} onFocus={onFocus}
    onChange={e => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />;
}

/** A colour: a picker, the value written out, and the book's swatches; empty clears it. */
function ColorField({ value, onChange, onFocus, allowNone }: { value: string | undefined; onChange: (v: string | undefined) => void; onFocus: () => void; allowNone?: boolean }) {
  const hex = value && /^#[0-9a-f]{6}$/i.test(value) ? value : '#000000';
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <input type="color" value={hex} onFocus={onFocus} onChange={e => onChange(e.target.value)} className="h-8 w-10 cursor-pointer rounded border border-zinc-200 bg-transparent p-0.5 dark:border-white/10" />
        <input className={inputCls} value={value ?? ''} placeholder={allowNone ? 'không có' : '#000000'} onFocus={onFocus} onChange={e => onChange(e.target.value || undefined)} />
      </div>
      <div className="flex flex-wrap gap-1">
        {allowNone && <button type="button" onClick={() => { onFocus(); onChange(undefined); }} title="Không màu" className="h-5 w-5 rounded-full border border-zinc-300 bg-[linear-gradient(135deg,transparent_45%,#ef476f_45%,#ef476f_55%,transparent_55%)]" />}
        {SWATCHES.map(c => <button key={c} type="button" title={c} onClick={() => { onFocus(); onChange(c); }} className="h-5 w-5 rounded-full ring-1 ring-black/10" style={{ background: c }} />)}
      </div>
    </div>
  );
}

function Seg<T extends string | number>({ value, options, onChange }: { value: T | undefined; options: { v: T; label: ReactNode; title?: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-md bg-zinc-100 p-0.5 dark:bg-white/5">
      {options.map(o => (
        <button key={String(o.v)} type="button" title={o.title} onClick={() => onChange(o.v)}
          className={`h-7 flex-1 rounded px-2 text-[12px] ${value === o.v ? 'bg-white font-semibold shadow-sm dark:bg-zinc-700' : 'text-zinc-500'}`}>{o.label}</button>
      ))}
    </div>
  );
}

function ElementPanel({ el, onChange, checkpoint, onUpload, uploading, onDelete, onDuplicate, onLayer, onNextStep, pic, onRenderPicture }: {
  pic: { busy: boolean; error?: string; line?: number } | null; onRenderPicture: () => void;
  el: DesignElement;
  onChange: (patch: Partial<DesignElement>, snapshot: boolean) => void;
  checkpoint: () => void;
  onUpload: () => void; uploading: boolean;
  onDelete: () => void; onDuplicate: () => void; onLayer: (d: 'up' | 'down') => void;
  onNextStep: (d: 'right' | 'down') => void;
}) {
  // Each field records one undo step when it is entered, then edits in place.
  const set = (patch: Partial<DesignElement>) => onChange(patch, false);
  const focus = checkpoint;
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <p className="font-semibold">{el.type === 'text' ? 'Chữ' : el.type === 'image' ? 'Ảnh' : el.type === 'connector' ? 'Đường nối'
          : el.type === 'math' ? (isLatexPicture(el.tex) ? 'Hình LaTeX' : 'Công thức')
          : ({ line: 'Đường kẻ', circle: 'Hình tròn', diamond: 'Hình thoi', rect: 'Hình chữ nhật' })[el.shape]}</p>
        <div className="flex gap-1">
          <IconBtn onClick={() => onLayer('up')} title="Đưa lên trên cùng"><BringToFront className="h-4 w-4" /></IconBtn>
          <IconBtn onClick={() => onLayer('down')} title="Đưa xuống dưới cùng"><SendToBack className="h-4 w-4" /></IconBtn>
          <IconBtn onClick={onDuplicate} title="Nhân bản (⌘D)"><Copy className="h-4 w-4" /></IconBtn>
          <IconBtn onClick={onDelete} title="Xoá (Delete)"><Trash2 className="h-4 w-4 text-rose-500" /></IconBtn>
        </div>
      </div>

      {el.type === 'text' && (
        <>
          <Section title="Nội dung">
            <textarea id="studio-text" className="min-h-28 w-full rounded-md border border-zinc-200 bg-white p-2 text-[13px] leading-relaxed outline-none focus:border-[#3a86ff] dark:border-white/10 dark:bg-zinc-800"
              value={el.text} onFocus={focus} onChange={e => set({ text: e.target.value })} />
            <p className="text-[11px] leading-snug text-zinc-500">Dòng trống để tách đoạn · “- ” để làm danh sách · **đậm** · *nghiêng*</p>
          </Section>
          <Section title="Chữ">
            <Seg value={el.font ?? 'sans'} onChange={v => { focus(); set({ font: v }); }} options={[
              { v: 'serif', label: <span style={{ fontFamily: 'Georgia, serif' }}>Có chân</span> },
              { v: 'sans', label: 'Không chân' }, { v: 'display', label: 'Tiêu đề' }, { v: 'mono', label: 'Mã' },
            ]} />
            <Row label="Cỡ"><NumberField value={el.size ?? 16} min={6} max={200} onFocus={focus} onChange={v => set({ size: v })} /></Row>
            <Row label="Đậm">
              <select className={`${inputCls} w-28`} value={el.weight ?? 400} onFocus={focus} onChange={e => set({ weight: Number(e.target.value) as TextElement['weight'] })}>
                {[400, 500, 600, 700, 800].map(w => <option key={w} value={w}>{w}</option>)}
              </select>
            </Row>
            <Row label="Dãn dòng"><NumberField value={el.lineHeight} step={0.05} min={0.8} max={3} onFocus={focus} onChange={v => set({ lineHeight: v })} /></Row>
            <Seg value={el.align ?? 'left'} onChange={v => { focus(); set({ align: v }); }} options={[{ v: 'left', label: 'Trái' }, { v: 'center', label: 'Giữa' }, { v: 'right', label: 'Phải' }]} />
            <Seg value={el.valign ?? 'top'} onChange={v => { focus(); set({ valign: v }); }} options={[{ v: 'top', label: 'Trên' }, { v: 'middle', label: 'Giữa' }, { v: 'bottom', label: 'Dưới' }]} />
            <div className="flex gap-3 text-[13px]">
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!el.italic} onChange={e => { focus(); set({ italic: e.target.checked || undefined }); }} />Nghiêng</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!el.uppercase} onChange={e => { focus(); set({ uppercase: e.target.checked || undefined }); }} />IN HOA</label>
            </div>
          </Section>
          <Section title="Màu chữ"><ColorField value={el.color} onFocus={focus} onChange={v => set({ color: v })} /></Section>
          <Section title="Nền khung chữ">
            <ColorField value={el.bg} allowNone onFocus={focus} onChange={v => set({ bg: v })} />
            <Row label="Đệm"><NumberField value={el.padding} min={0} max={200} onFocus={focus} onChange={v => set({ padding: v })} /></Row>
            <Row label="Bo góc"><NumberField value={el.radius} min={0} max={400} onFocus={focus} onChange={v => set({ radius: v })} /></Row>
          </Section>
        </>
      )}

      {el.type === 'math' && <MathPanel el={el} set={set} focus={focus} pic={pic} onRender={onRenderPicture} />}

      {el.type === 'image' && (
        <Section title="Ảnh">
          {/* eslint-disable-next-line @next/next/no-img-element -- the picked picture */}
          <img src={el.src} alt="" className="max-h-36 w-full rounded-md bg-zinc-100 object-contain" />
          <button type="button" onClick={onUpload} disabled={uploading}
            className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md bg-zinc-100 text-[13px] font-medium hover:bg-zinc-200 disabled:opacity-60 dark:bg-white/10">
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}Đổi ảnh từ máy
          </button>
          <input className={inputCls} value={el.src} placeholder="https://… hoặc /đường-dẫn" onFocus={focus} onChange={e => set({ src: e.target.value })} />
          <Seg value={el.fit ?? 'cover'} onChange={v => { focus(); set({ fit: v }); }} options={[{ v: 'cover', label: 'Lấp đầy' }, { v: 'contain', label: 'Vừa khung' }]} />
          <Row label="Bo góc"><NumberField value={el.radius} min={0} max={400} onFocus={focus} onChange={v => set({ radius: v })} /></Row>
          <label className="flex items-center gap-1.5 text-[13px]"><input type="checkbox" checked={!!el.shadow} onChange={e => { focus(); set({ shadow: e.target.checked || undefined }); }} />Đổ bóng</label>
          <input className={inputCls} value={el.alt ?? ''} placeholder="Mô tả ảnh (cho người không xem được ảnh)" onFocus={focus} onChange={e => set({ alt: e.target.value || undefined })} />
          <input className={inputCls} value={el.caption ?? ''} placeholder="Chú thích dưới ảnh" onFocus={focus} onChange={e => set({ caption: e.target.value || undefined })} />
        </Section>
      )}

      {el.type === 'connector' && (
        <>
          <Section title="Kiểu đường">
            <Seg value={el.route ?? 'straight'} onChange={v => { focus(); set({ route: v }); }} options={[{ v: 'straight', label: 'Thẳng' }, { v: 'elbow', label: 'Gấp khúc' }, { v: 'curve', label: 'Cong' }]} />
            <Row label="Đầu"><Seg value={el.startHead ?? 'none'} onChange={v => { focus(); set({ startHead: v }); }} options={[{ v: 'none', label: '—' }, { v: 'arrow', label: '◀' }, { v: 'dot', label: '●' }]} /></Row>
            <Row label="Cuối"><Seg value={el.endHead ?? 'arrow'} onChange={v => { focus(); set({ endHead: v }); }} options={[{ v: 'none', label: '—' }, { v: 'arrow', label: '▶' }, { v: 'dot', label: '●' }]} /></Row>
            <label className="flex items-center gap-1.5 text-[13px]"><input type="checkbox" checked={!!el.dashed} onChange={e => { focus(); set({ dashed: e.target.checked || undefined }); }} />Nét đứt</label>
            <button type="button" onClick={() => { focus(); set({ from: el.to, to: el.from, startHead: el.endHead ?? 'arrow', endHead: el.startHead ?? 'none' }); }}
              className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md bg-zinc-100 text-[13px] font-medium hover:bg-zinc-200 dark:bg-white/10"><ArrowLeftRight className="h-4 w-4" />Đảo chiều</button>
          </Section>
          <Section title="Chữ trên đường">
            <input className={inputCls} value={el.label ?? ''} placeholder="ví dụ: Có / Không" onFocus={focus} onChange={e => set({ label: e.target.value || undefined })} />
          </Section>
          <Section title="Màu và độ dày">
            <ColorField value={el.stroke} onFocus={focus} onChange={v => set({ stroke: v })} />
            <Row label="Độ dày"><NumberField value={el.strokeWidth ?? 2} min={0.5} max={20} step={0.5} onFocus={focus} onChange={v => set({ strokeWidth: v })} /></Row>
          </Section>
          <p className="text-[11px] leading-snug text-zinc-500">Kéo chấm ở hai đầu sang hình khác để nối lại. Chấm đặc là đang bám vào một hình: hình đi đâu, đường theo đó.</p>
        </>
      )}

      {el.type === 'shape' && el.shape !== 'line' && (
        <Section title="Chữ trong hình">
          <textarea className="min-h-16 w-full rounded-md border border-zinc-200 bg-white p-2 text-[13px] outline-none focus:border-[#3a86ff] dark:border-white/10 dark:bg-zinc-800"
            id="studio-text" value={el.text ?? ''} placeholder="Tên bước, câu hỏi…" onFocus={focus} onChange={e => set({ text: e.target.value || undefined })} />
          <Row label="Cỡ"><NumberField value={el.textSize ?? 16} min={6} max={120} onFocus={focus} onChange={v => set({ textSize: v })} /></Row>
          <Row label="Đậm">
            <select className={`${inputCls} w-28`} value={el.textWeight ?? 600} onFocus={focus} onChange={e => set({ textWeight: Number(e.target.value) as ShapeElement['textWeight'] })}>
              {[400, 500, 600, 700, 800].map(w => <option key={w} value={w}>{w}</option>)}
            </select>
          </Row>
          <span className="text-zinc-600 dark:text-zinc-400">Màu chữ</span>
          <ColorField value={el.textColor} onFocus={focus} onChange={v => set({ textColor: v })} />
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button type="button" onClick={() => onNextStep('right')} className="inline-flex h-8 items-center justify-center gap-1 rounded-md bg-zinc-100 text-[12px] font-medium hover:bg-zinc-200 dark:bg-white/10"><ArrowRight className="h-3.5 w-3.5" />Bước bên phải</button>
            <button type="button" onClick={() => onNextStep('down')} className="inline-flex h-8 items-center justify-center gap-1 rounded-md bg-zinc-100 text-[12px] font-medium hover:bg-zinc-200 dark:bg-white/10"><ArrowDown className="h-3.5 w-3.5" />Bước bên dưới</button>
          </div>
        </Section>
      )}

      {el.type === 'shape' && (
        <Section title={el.shape === 'line' ? 'Đường kẻ' : 'Hình'}>
          {el.shape !== 'line' && <><span className="text-zinc-600 dark:text-zinc-400">Màu nền</span><ColorField value={el.fill} allowNone onFocus={focus} onChange={v => set({ fill: v })} /></>}
          <span className="text-zinc-600 dark:text-zinc-400">{el.shape === 'line' ? 'Màu' : 'Viền'}</span>
          <ColorField value={el.stroke} allowNone onFocus={focus} onChange={v => set({ stroke: v })} />
          <Row label="Độ dày"><NumberField value={el.strokeWidth} min={0} max={40} onFocus={focus} onChange={v => set({ strokeWidth: v })} /></Row>
          {el.shape === 'rect' && <Row label="Bo góc"><NumberField value={el.radius} min={0} max={400} onFocus={focus} onChange={v => set({ radius: v })} /></Row>}
        </Section>
      )}

      {el.type !== 'connector' && <Section title="Vị trí">
        <div className="grid grid-cols-2 gap-2">
          {(['x', 'y', 'w', 'h'] as const).map(k => (
            <label key={k} className="flex items-center gap-1.5"><span className="w-4 text-zinc-500">{({ x: 'X', y: 'Y', w: 'R', h: 'C' })[k]}</span>
              <NumberField value={Math.round(el[k])} onFocus={focus} onChange={v => set({ [k]: v ?? 0 } as Partial<DesignElement>)} /></label>
          ))}
        </div>
        <Row label="Xoay"><NumberField value={el.rotate} min={-180} max={180} onFocus={focus} onChange={v => set({ rotate: v })} /></Row>
        <Row label="Độ mờ">
          <input type="range" min={0} max={1} step={0.05} value={el.opacity ?? 1} onPointerDown={focus} onChange={e => set({ opacity: Number(e.target.value) })} className="w-28" />
        </Row>
      </Section>}
    </div>
  );
}

function PagePanel({ page, index, onChange, checkpoint, onUpload, uploading }: {
  page: DesignPage; index: number;
  onChange: (bg: Fill | undefined, snapshot: boolean) => void;
  checkpoint: () => void;
  onUpload: () => void; uploading: boolean;
}) {
  const bg = page.bg ?? {};
  const set = (patch: Partial<Fill>) => onChange({ ...bg, ...patch }, false);
  const mode: 'color' | 'gradient' = bg.gradient ? 'gradient' : 'color';
  return (
    <div>
      <p className="mb-1 font-semibold">Trang {index + 1}</p>
      <p className="mb-4 text-[12px] leading-snug text-zinc-500">Bấm vào chữ, ảnh hay hình trên trang để sửa. Bấm ra ngoài để quay lại đây.</p>
      <Section title="Nền trang">
        <Seg value={mode} onChange={v => {
          checkpoint();
          if (v === 'gradient') set({ gradient: { from: bg.color ?? '#ff7a59', to: '#ffcf6b', angle: 150 } });
          else onChange({ ...bg, gradient: undefined }, false);
        }} options={[{ v: 'color', label: 'Một màu' }, { v: 'gradient', label: 'Chuyển màu' }]} />
        {mode === 'color' && <ColorField value={bg.color} onFocus={checkpoint} onChange={v => set({ color: v })} />}
        {mode === 'gradient' && bg.gradient && (
          <>
            <span className="text-zinc-600 dark:text-zinc-400">Từ</span>
            <ColorField value={bg.gradient.from} onFocus={checkpoint} onChange={v => v && set({ gradient: { ...bg.gradient!, from: v } })} />
            <span className="text-zinc-600 dark:text-zinc-400">Giữa (tuỳ chọn)</span>
            <ColorField value={bg.gradient.via} allowNone onFocus={checkpoint} onChange={v => set({ gradient: { ...bg.gradient!, via: v } })} />
            <span className="text-zinc-600 dark:text-zinc-400">Đến</span>
            <ColorField value={bg.gradient.to} onFocus={checkpoint} onChange={v => v && set({ gradient: { ...bg.gradient!, to: v } })} />
            <Row label="Góc"><NumberField value={bg.gradient.angle ?? 135} min={0} max={360} onFocus={checkpoint} onChange={v => set({ gradient: { ...bg.gradient!, angle: v } })} /></Row>
          </>
        )}
      </Section>
      <Section title="Ảnh nền">
        {bg.image ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- the page's background picture */}
            <img src={bg.image.src} alt="" className="max-h-36 w-full rounded-md bg-zinc-100 object-contain" />
            <Seg value={bg.image.fit ?? 'cover'} onChange={v => { checkpoint(); set({ image: { ...bg.image!, fit: v } }); }} options={[{ v: 'cover', label: 'Lấp đầy' }, { v: 'contain', label: 'Vừa trang' }]} />
            <Row label="Độ rõ">
              <input type="range" min={0.05} max={1} step={0.05} value={bg.image.opacity ?? 1} onPointerDown={checkpoint} onChange={e => set({ image: { ...bg.image!, opacity: Number(e.target.value) } })} className="w-28" />
            </Row>
            <button type="button" onClick={() => { checkpoint(); set({ image: undefined }); }} className="text-[13px] font-medium text-rose-500 hover:underline">Bỏ ảnh nền</button>
          </>
        ) : null}
        <button type="button" onClick={onUpload} disabled={uploading}
          className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md bg-zinc-100 text-[13px] font-medium hover:bg-zinc-200 disabled:opacity-60 dark:bg-white/10">
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}{bg.image ? 'Đổi ảnh nền' : 'Chọn ảnh nền từ máy'}
        </button>
      </Section>
    </div>
  );
}

function IconBtn({ children, onClick, title }: { children: ReactNode; onClick: () => void; title: string }) {
  return <button type="button" onClick={onClick} title={title} aria-label={title} className="flex h-8 w-8 items-center justify-center rounded-md hover:bg-zinc-100 dark:hover:bg-white/10">{children}</button>;
}

/** A formula (set live by KaTeX) or a LaTeX drawing (compiled by the server when asked, and on saving). */
function MathPanel({ el, set, focus, pic, onRender }: {
  el: MathElement; set: (patch: Partial<DesignElement>) => void; focus: () => void;
  pic: { busy: boolean; error?: string; line?: number } | null; onRender: () => void;
}) {
  const picture = isLatexPicture(el.tex);
  const stale = picture && !pic?.busy && (!el.src || !el.key);
  return (
    <>
      <Section title={picture ? 'Mã LaTeX (TikZ)' : 'Công thức LaTeX'}>
        <textarea spellCheck={false} className={`${picture ? 'min-h-56' : 'min-h-20'} w-full rounded-md border border-zinc-200 bg-white p-2 font-mono text-[12px] leading-relaxed outline-none focus:border-[#3a86ff] dark:border-white/10 dark:bg-zinc-800`}
          value={el.tex} onFocus={focus} onChange={e => set({ tex: e.target.value } as Partial<MathElement>)}
          onBlur={() => { if (picture && el.tex.trim()) onRender(); }} />
        {picture ? (
          <>
            <button type="button" onClick={onRender} disabled={pic?.busy}
              className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md bg-zinc-900 text-[13px] font-medium text-white hover:bg-zinc-700 disabled:opacity-60 dark:bg-white dark:text-zinc-900">
              {pic?.busy ? <><Loader2 className="h-4 w-4 animate-spin" />Đang dịch…</> : 'Dịch hình'}
            </button>
            {pic?.error && <p className="rounded-md bg-rose-50 p-2 text-[12px] leading-snug text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{pic.error}</p>}
            {stale && !pic?.error && <p className="text-[11px] text-amber-600">Hình chưa dịch theo mã mới: bấm “Dịch hình” (khi lưu cũng tự dịch).</p>}
            <p className="text-[11px] leading-snug text-zinc-500">
              Kiểu có sẵn theo màu Lenote: <code>buoc</code>, <code>cauhoi</code>, <code>ketqua</code>, <code>ghichu</code>, <code>canhbao</code> cho ô; <code>noi</code> cho mũi tên; <code>nhan</code> cho chữ trên đường. Ví dụ <code>\node[cauhoi] (a) {'{Đúng?}'};</code>
            </p>
          </>
        ) : (
          <p className="text-[11px] leading-snug text-zinc-500">Viết như trong <code>$$…$$</code>, ví dụ <code>\frac{'{a}{b}'}</code>, <code>\sum_{'{k=1}'}^n</code>. Trong ô chữ thường, viết <code>$x^2$</code> để chèn công thức giữa câu.</p>
        )}
      </Section>
      {!picture && (
        <Section title="Hiển thị">
          <Row label="Cỡ"><NumberField value={el.size ?? 22} min={6} max={200} onFocus={focus} onChange={v => set({ size: v } as Partial<MathElement>)} /></Row>
          <Seg value={el.align ?? 'center'} onChange={v => { focus(); set({ align: v } as Partial<MathElement>); }} options={[{ v: 'left', label: 'Trái' }, { v: 'center', label: 'Giữa' }, { v: 'right', label: 'Phải' }]} />
        </Section>
      )}
      {!picture && <Section title="Màu"><ColorField value={el.color} onFocus={focus} onChange={v => set({ color: v } as Partial<MathElement>)} /></Section>}
      {picture && (
        <Section title="Mô tả">
          <input className={inputCls} value={el.alt ?? ''} placeholder="Hình này nói gì (cho người không xem được hình)" onFocus={focus} onChange={e => set({ alt: e.target.value || undefined } as Partial<MathElement>)} />
        </Section>
      )}
    </>
  );
}
