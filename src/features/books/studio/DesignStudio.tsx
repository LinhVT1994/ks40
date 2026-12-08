'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  ArrowDown, ArrowLeft, ArrowUp, BringToFront, Circle, Copy, Eye, ImagePlus, Loader2, Minus, Plus, Redo2, Save,
  SendToBack, Square, Trash2, Type, Undo2, Upload, X,
} from 'lucide-react';
import DesignedPage from '@/features/books/design/DesignedPage';
import { TEMPLATES, uid } from '@/features/books/design/templates';
import { PAGE_H, PAGE_W, type BookDesign, type DesignElement, type DesignPage, type Fill, type ImageElement, type ShapeElement, type TextElement } from '@/features/books/design/types';
import { saveChapterDesignAction } from '@/features/books/actions/design';

/**
 * The book studio: design a chapter page by page. Pages on the left, the page on a canvas in the middle (click to
 * pick, drag to move, handles to resize, snapping to the page's edges and centre), what is picked on the right.
 * Undo and redo, keyboard nudges, templates for new pages, pictures uploaded or linked. Saving checks the design as the
 * reader does and keeps the chapter's text in step with its pages.
 */

const SWATCHES = ['#ffffff', '#fffaf3', '#f5f5f7', '#1d1d1f', '#2b2d42', '#1b1b2f', '#ef476f', '#ff7a59', '#ffd166', '#06d6a0', '#118ab2', '#3a86ff', '#8338ec', '#e3f0ff', '#ece0ff', '#fff1c7'];
const SNAP = 6;
type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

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
      if (r.success) { setDirty(false); toast.success(`Đã lưu ${r.pages} trang`); }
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

  // ── Adding ──
  const add = useCallback((el: Omit<TextElement, 'id'> | Omit<ImageElement, 'id'> | Omit<ShapeElement, 'id'>) => {
    const e = { ...el, id: uid() } as DesignElement;
    setPage(p => ({ ...p, elements: [...p.elements, e] }));
    setSelId(e.id);
  }, [setPage]);
  const addText = () => add({ type: 'text', x: 80, y: 320, w: 440, h: 120, text: 'Chữ mới', font: 'serif', size: 28, weight: 700, color: '#1d1d1f' });
  const addShape = (shape: ShapeElement['shape']) => add(shape === 'line'
    ? { type: 'shape', shape, x: 200, y: 398, w: 200, h: 4, stroke: '#1d1d1f', strokeWidth: 4 }
    : { type: 'shape', shape, x: 200, y: 300, w: 200, h: 200, fill: '#ffd166', radius: shape === 'rect' ? 24 : undefined });
  const addImage = (src: string) => add({ type: 'image', x: 60, y: 200, w: 480, h: 360, src, fit: 'cover', radius: 20 });

  const removeSel = useCallback(() => {
    if (!selId) return;
    setPage(p => ({ ...p, elements: p.elements.filter(e => e.id !== selId) }));
    setSelId(null);
  }, [selId, setPage]);
  const duplicateSel = useCallback(() => {
    if (!sel) return;
    const copy = { ...sel, id: uid(), x: sel.x + 16, y: sel.y + 16 } as DesignElement;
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
    const copy: DesignPage = { ...p, id: uid('p'), elements: p.elements.map(e => ({ ...e, id: uid() })) };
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
  const drag = useRef<{ id: string; mode: 'move' | Handle; sx: number; sy: number; box: { x: number; y: number; w: number; h: number }; moved: boolean } | null>(null);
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
  const onPointerDown = (e: React.PointerEvent, el: DesignElement, mode: 'move' | Handle) => {
    e.stopPropagation(); e.preventDefault();
    setSelId(el.id);
    drag.current = { id: el.id, mode, sx: e.clientX, sy: e.clientY, box: { x: el.x, y: el.y, w: el.w, h: el.h }, moved: false };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.sx) / scale, dy = (e.clientY - d.sy) / scale;
    if (!d.moved && Math.abs(dx) + Math.abs(dy) < 2) return;
    if (!d.moved) { checkpoint(); d.moved = true; }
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
  const onPointerUp = () => { drag.current = null; setGuides({}); };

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
      if (e.key === 'Escape') { setSelId(null); setPicker(false); return; }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selId) { e.preventDefault(); removeSel(); return; }
      if (sel && e.key.startsWith('Arrow')) {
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
  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const body = new FormData(); body.append('file', file);
      const res = await fetch('/api/upload', { method: 'POST', body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) throw new Error(data.error || 'Tải ảnh lên không được.');
      uploadTarget.current(data.url);
    } catch (err) { toast.error(err instanceof Error ? err.message : 'Tải ảnh lên không được.'); }
    finally { setUploading(false); if (fileInput.current) fileInput.current.value = ''; }
  };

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
          <ToolBtn onClick={() => pickFile(addImage)} title="Thêm ảnh từ máy"><ImagePlus className="h-4 w-4" /><span>Ảnh</span></ToolBtn>
          <ToolBtn onClick={() => addShape('rect')} title="Hình chữ nhật"><Square className="h-4 w-4" /></ToolBtn>
          <ToolBtn onClick={() => addShape('circle')} title="Hình tròn"><Circle className="h-4 w-4" /></ToolBtn>
          <ToolBtn onClick={() => addShape('line')} title="Đường kẻ"><Minus className="h-4 w-4" /></ToolBtn>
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
        <main ref={stage} className="relative flex min-w-0 flex-1 items-center justify-center overflow-hidden" onPointerDown={() => setSelId(null)}>
          <div className="relative shadow-[0_20px_60px_-20px_rgba(0,0,0,0.35)]" style={{ width: PAGE_W * scale, height: PAGE_H * scale }}
            onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
            <DesignedPage page={page} className="pointer-events-none absolute inset-0 w-full" />
            {/* Hit boxes, on top of the drawn page, in the same order */}
            <div className="absolute inset-0">
              {page.elements.map(el => (
                <div key={el.id} onPointerDown={e => onPointerDown(e, el, 'move')}
                  onDoubleClick={() => { if (el.type === 'text') document.getElementById('studio-text')?.focus(); }}
                  className={`absolute cursor-move ${el.id === selId ? '' : 'hover:outline hover:outline-1 hover:outline-[#3a86ff]/60'}`}
                  style={{ left: el.x * scale, top: el.y * scale, width: el.w * scale, height: Math.max(el.h, 6) * scale, transform: el.rotate ? `rotate(${el.rotate}deg)` : undefined }} />
              ))}
              {sel && (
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
            Trang {idx + 1}/{pages.length} · Kéo để di chuyển · Giữ Alt để tắt hít · ⌘D nhân bản · Delete xoá
          </p>
        </main>

        {/* Properties */}
        <aside className="w-72 shrink-0 overflow-y-auto border-l border-black/5 bg-white p-4 text-sm dark:border-white/10 dark:bg-zinc-900">
          {sel ? (
            <ElementPanel key={sel.id} el={sel} onChange={(patch, snap) => setEl(sel.id, patch, snap)} checkpoint={checkpoint}
              onUpload={() => pickFile(url => setEl(sel.id, { src: url } as Partial<DesignElement>))} uploading={uploading}
              onDelete={removeSel} onDuplicate={duplicateSel} onLayer={layer} />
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

function ToolBtn({ children, onClick, title, disabled }: { children: ReactNode; onClick: () => void; title: string; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} title={title} aria-label={title} disabled={disabled}
      className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition hover:bg-white disabled:opacity-35 dark:hover:bg-white/10">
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

function ElementPanel({ el, onChange, checkpoint, onUpload, uploading, onDelete, onDuplicate, onLayer }: {
  el: DesignElement;
  onChange: (patch: Partial<DesignElement>, snapshot: boolean) => void;
  checkpoint: () => void;
  onUpload: () => void; uploading: boolean;
  onDelete: () => void; onDuplicate: () => void; onLayer: (d: 'up' | 'down') => void;
}) {
  // Each field records one undo step when it is entered, then edits in place.
  const set = (patch: Partial<DesignElement>) => onChange(patch, false);
  const focus = checkpoint;
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <p className="font-semibold">{el.type === 'text' ? 'Chữ' : el.type === 'image' ? 'Ảnh' : el.shape === 'line' ? 'Đường kẻ' : el.shape === 'circle' ? 'Hình tròn' : 'Hình chữ nhật'}</p>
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

      {el.type === 'shape' && (
        <Section title={el.shape === 'line' ? 'Đường kẻ' : 'Hình'}>
          {el.shape !== 'line' && <><span className="text-zinc-600 dark:text-zinc-400">Màu nền</span><ColorField value={el.fill} allowNone onFocus={focus} onChange={v => set({ fill: v })} /></>}
          <span className="text-zinc-600 dark:text-zinc-400">{el.shape === 'line' ? 'Màu' : 'Viền'}</span>
          <ColorField value={el.stroke} allowNone onFocus={focus} onChange={v => set({ stroke: v })} />
          <Row label="Độ dày"><NumberField value={el.strokeWidth} min={0} max={40} onFocus={focus} onChange={v => set({ strokeWidth: v })} /></Row>
          {el.shape === 'rect' && <Row label="Bo góc"><NumberField value={el.radius} min={0} max={400} onFocus={focus} onChange={v => set({ radius: v })} /></Row>}
        </Section>
      )}

      <Section title="Vị trí">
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
      </Section>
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
