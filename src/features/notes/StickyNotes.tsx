'use client';

/*
 * Sticky notes on the page being read. A member sticks one from the Tools menu (or ⌘⇧M); it lands in view, can be
 * dragged anywhere by its top strip, written in, recoloured, folded to a small tab or thrown away. Notes belong to
 * the page: they scroll with it and are back in the same place on the next visit. Writing saves by itself.
 *
 * Laid over the page's surface (absolute, in a portal): `x` is a fraction of its width, so a note keeps its side of
 * the page when the window changes size; `y` is pixels from its top, so it stays by the same paragraph. The surface
 * is the document, or on pages that scroll inside a box of their own (admin, the editor) that box: marked
 * [data-note-surface], or else the widest box that scrolls when the document does not. Notes scroll with it.
 */
import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { usePathname, useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { Minus, Scissors, Spline, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { createPageNoteAction, deletePageNoteAction, getPageNotesAction, getThreadsAction, linkNotesAction, unlinkNotesAction, updatePageNoteAction, type NoteThread } from './actions';
import { play } from './sounds';
import { browserOnNotesHost, canonicalPath } from './host';
import { ADD_NOTE_EVENT, NOTE_COLORS, NOTE_PROMPTS, PAGE_NOTE_LIMITS as L, PAPER, tiltOf, type PageNote } from './lib';

const WIDTH = 248;
// Everywhere a member works, save signing in and pages embedded elsewhere.
const HIDE_PATHS = ['/login', '/register', '/forgot-password', '/reset-password', '/onboarding', '/embed'];

/** Where notes are laid on this page: the document, or the box the page scrolls in. */
function findSurface(): HTMLElement | null {
  const marked = document.querySelector<HTMLElement>('[data-note-surface]');
  if (marked) return marked;
  const doc = document.documentElement;
  if (doc.scrollHeight > window.innerHeight + 4) return null;
  let best: HTMLElement | null = null;
  for (const el of Array.from(document.querySelectorAll<HTMLElement>('main, div, section'))) {
    if (el.clientHeight < window.innerHeight * 0.5 || el.scrollHeight <= el.clientHeight + 4) continue;
    if (!/(auto|scroll)/.test(getComputedStyle(el).overflowY)) continue;
    if (!best || el.clientWidth > best.clientWidth) best = el;
  }
  return best;
}

/** A point on the surface, from one in the window. */
function toSurface(surface: HTMLElement | null, clientX: number, clientY: number) {
  if (!surface) return { x: clientX + window.scrollX, y: clientY + window.scrollY };
  const r = surface.getBoundingClientRect();
  return { x: clientX - r.left + surface.scrollLeft, y: clientY - r.top + surface.scrollTop };
}


export default function StickyNotes() {
  // The page's address as notes are kept under it: on notes.lenote.dev "/board" is "/notes/board".
  const pathname = canonicalPath(usePathname(), browserOnNotesHost());
  const { data: session, status } = useSession();
  const role = (session?.user as { role?: string } | undefined)?.role;
  // As the Tools menu that sticks them: Premium members and admins.
  const allowed = status === 'authenticated' && (role === 'PREMIUM' || role === 'ADMIN') && !HIDE_PATHS.some(p => pathname.startsWith(p))
    // The notebook's list shows notes as cards; its board is where they are stuck.
    && pathname !== '/notes';

  const [notes, setNotes] = useState<PageNote[]>([]);
  const router = useRouter();
  // In the notebook its sidebar counts the notes: it is brought up to date when one is stuck or thrown away.
  const recount = useCallback(() => { if (pathname.startsWith('/notes')) router.refresh(); }, [pathname, router]);
  const [pageW, setPageW] = useState(0);
  const [fresh, setFresh] = useState<string | null>(null);
  const [surface, setSurface] = useState<HTMLElement | null>(null);
  // On a board, notes can be tied together with threads: the one a thread is being drawn from.
  const onBoard = pathname === '/notes/board' || pathname.startsWith('/notes/board/');
  const [threads, setThreads] = useState<NoteThread[]>([]);
  const [linking, setLinking] = useState<string | null>(null);

  // The surface is found again on each page, once it has rendered, and measured when it changes size.
  useEffect(() => {
    if (!allowed) return;
    let el: HTMLElement | null = null;
    const measure = () => setPageW(el ? el.clientWidth : document.documentElement.clientWidth);
    const ro = new ResizeObserver(measure);
    const t = setTimeout(() => {
      el = findSurface();
      // A box that holds notes is where they are placed from.
      if (el && getComputedStyle(el).position === 'static') el.style.position = 'relative';
      setSurface(el);
      measure();
      ro.observe(el ?? document.documentElement);
    }, 250);
    window.addEventListener('resize', measure);
    return () => { clearTimeout(t); ro.disconnect(); window.removeEventListener('resize', measure); };
  }, [allowed, pathname]);

  // The page's notes, fetched again on each page.
  useEffect(() => {
    let live = true;
    if (!allowed) { queueMicrotask(() => live && setNotes([])); return () => { live = false; }; }
    getPageNotesAction(pathname).then(n => { if (live) setNotes(n); }).catch(() => {});
    if (onBoard) getThreadsAction(pathname).then(t => { if (live) setThreads(t); }).catch(() => {});
    else queueMicrotask(() => live && setThreads([]));
    return () => { live = false; };
  }, [allowed, pathname, onBoard]);

  // Esc lets go of a thread being drawn.
  useEffect(() => {
    if (!linking) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setLinking(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [linking]);

  const tie = async (toId: string) => {
    const fromId = linking;
    setLinking(null);
    if (!fromId || fromId === toId) return;
    const res = await linkNotesAction(fromId, toId);
    if (!res.ok) { toast.error(res.error); return; }
    play('thread');
    setThreads(ts => (ts.some(t => t.id === res.note.id) ? ts : [...ts, res.note]));
  };
  const cut = async (id: string) => {
    setThreads(ts => ts.filter(t => t.id !== id));
    const res = await unlinkNotesAction(id);
    if (!res.ok) toast.error(res.error);
  };

  const add = useCallback(async () => {
    // A status board takes cards in its lanes, not notes floating over it: it answers the same shortcut itself.
    if (!allowed || document.querySelector('[data-note-lanes]')) return;
    const w = surface ? surface.clientWidth : document.documentElement.clientWidth;
    // In view, a little right of the middle, staggered so notes stuck one after another don't hide each other.
    const k = notes.length % 5;
    const top = surface ? Math.max(0, -surface.getBoundingClientRect().top) : 0;
    const view = surface ? Math.min(surface.clientHeight, window.innerHeight) : window.innerHeight;
    const x = Math.min(w - WIDTH - 16, w / 2 + 40 + k * 44) / w;
    const y = (surface ? surface.scrollTop + top : window.scrollY) + view * 0.2 + k * 38;
    const res = await createPageNoteAction({ path: pathname, x, y, color: NOTE_COLORS[notes.length % NOTE_COLORS.length] });
    if (!res.ok) { toast.error(res.error); return; }
    setNotes(ns => [...ns, res.note]);
    setFresh(res.note.id);
    play('stick');
    recount();
  }, [allowed, notes.length, pathname, surface, recount]);

  useEffect(() => {
    const onAdd = () => { void add(); };
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'm') { e.preventDefault(); void add(); }
    };
    window.addEventListener(ADD_NOTE_EVENT, onAdd);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener(ADD_NOTE_EVENT, onAdd); window.removeEventListener('keydown', onKey); };
  }, [add]);

  const patch = (id: string, p: Partial<PageNote>) => setNotes(ns => ns.map(n => (n.id === id ? { ...n, ...p } : n)));
  const save = async (id: string, p: Partial<Pick<PageNote, 'content' | 'color' | 'x' | 'y' | 'collapsed'>>) => {
    const res = await updatePageNoteAction(id, p);
    if (!res.ok) toast.error(res.error);
    return res.ok;
  };
  const remove = async (id: string) => {
    // Crumpled away first, then gone, with its threads.
    play('remove');
    await new Promise(r => setTimeout(r, 300));
    setNotes(ns => ns.filter(n => n.id !== id));
    setThreads(ts => ts.filter(t => t.fromId !== id && t.toId !== id));
    const res = await deletePageNoteAction(id);
    if (!res.ok) toast.error(res.error);
    recount();
  };

  if (!allowed || !pageW || notes.length === 0) return null;
  return createPortal(
    <div aria-label="Note của bạn trên trang này">
      {onBoard && threads.length > 0 && <Threads threads={threads} notes={notes} pageW={pageW} onCut={cut} />}
      {notes.map(n => (
        <Note key={n.id} note={n} pageW={pageW} surface={surface} autoFocus={fresh === n.id}
          onChange={p => patch(n.id, p)} onSave={p => save(n.id, p)} onDelete={() => remove(n.id)}
          thread={onBoard ? { drawing: linking, start: () => setLinking(l => (l === n.id ? null : n.id)), end: () => void tie(n.id) } : undefined} />
      ))}
      {linking && (
        <div className="note-hand fixed bottom-6 left-1/2 z-[120] -translate-x-1/2 rounded-full bg-zinc-900/90 px-5 py-2.5 text-[17px] text-white shadow-lg">
          🧵 Bấm vào một note khác để nối · <button type="button" className="underline" onClick={() => setLinking(null)}>thôi</button>
        </div>
      )}
    </div>,
    surface ?? document.body,
  );
}

/** Where a note's thread is tied: its pin at the top middle, or the middle of its tab when folded. */
function anchorOf(n: PageNote, pageW: number) {
  const left = Math.min(pageW - WIDTH - 8, Math.max(8, n.x * pageW));
  return n.collapsed ? { x: left + WIDTH - 22, y: n.y + 22 } : { x: left + WIDTH / 2, y: n.y + 4 };
}

/** Red threads between notes on a board, hanging a little as real ones do. A thread is cut by clicking it, then ✂. */
function Threads({ threads, notes, pageW, onCut }: { threads: NoteThread[]; notes: PageNote[]; pageW: number; onCut: (id: string) => void }) {
  const [picked, setPicked] = useState<string | null>(null);
  const byId = new Map(notes.map(n => [n.id, n]));
  const height = Math.max(0, ...notes.map(n => n.y)) + 600;
  return (
    <svg className="pointer-events-none absolute left-0 top-0 z-[89] overflow-visible" width={pageW} height={height} role="group" aria-label="Sợi chỉ nối các note">
      {threads.map(t => {
        const a = byId.get(t.fromId), b = byId.get(t.toId);
        if (!a || !b) return null;
        const p = anchorOf(a, pageW), q = anchorOf(b, pageW);
        const sag = 30 + Math.hypot(q.x - p.x, q.y - p.y) * 0.12;
        const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2 + sag;
        const d = `M ${p.x} ${p.y} Q ${mx} ${my} ${q.x} ${q.y}`;
        // The middle of the curve, where the scissors sit.
        const cx = (p.x + 2 * mx + q.x) / 4, cy = (p.y + 2 * my + q.y) / 4;
        return (
          <g key={t.id}>
            <path d={d} fill="none" stroke="rgb(0 0 0 / .18)" strokeWidth={3} transform="translate(1.5 3)" aria-hidden />
            <path d={d} fill="none" stroke={picked === t.id ? '#f59f00' : '#d6336c'} strokeWidth={2.4} strokeLinecap="round" aria-hidden />
            <path d={d} fill="none" stroke="transparent" strokeWidth={14} className="cursor-pointer" aria-hidden style={{ pointerEvents: 'stroke' }}
              onClick={() => setPicked(x => (x === t.id ? null : t.id))} />
            {picked === t.id && (
              <foreignObject x={cx - 18} y={cy - 18} width={36} height={36} style={{ pointerEvents: 'auto' }}>
                <button type="button" aria-label="Cắt sợi chỉ" title="Cắt sợi chỉ" onClick={() => { setPicked(null); onCut(t.id); }}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-rose-600 shadow-md ring-1 ring-black/10 transition hover:scale-110">
                  <Scissors size={16} />
                </button>
              </foreignObject>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function Note({ note, pageW, surface, autoFocus, onChange, onSave, onDelete, thread }: {
  note: PageNote; pageW: number; surface: HTMLElement | null; autoFocus: boolean;
  onChange: (p: Partial<PageNote>) => void; onSave: (p: Partial<PageNote>) => Promise<boolean>; onDelete: () => void;
  /** On a board: the note a thread is being drawn from, starting one from this note, and ending one on it. */
  thread?: { drawing: string | null; start: () => void; end: () => void };
}) {
  // While a thread is being drawn from another note, a click on this one ties it here.
  const target = !!thread?.drawing && thread.drawing !== note.id;
  const paper = PAPER[note.color];
  const left = Math.min(pageW - WIDTH - 8, Math.max(8, note.x * pageW));
  const [saved, setSaved] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [confirm, setConfirm] = useState(false);
  const [lifted, setLifted] = useState(false);
  const [gone, setGone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const tilt = tiltOf(note.id);
  const [prompt] = useState(() => NOTE_PROMPTS[Math.abs(Math.round(tilt * 10)) % NOTE_PROMPTS.length]);

  // The text saves itself a moment after the last key.
  const write = (content: string) => {
    onChange({ content });
    setSaved('saving');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => { setSaved((await onSave({ content })) ? 'saved' : 'idle'); }, 700);
  };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  // A new note is ready to write in. It is stuck in view already: focusing must not scroll the page.
  useEffect(() => { if (autoFocus) area.current?.focus({ preventScroll: true }); }, [autoFocus]);

  // The textarea grows with its text.
  useEffect(() => {
    const t = area.current; if (!t) return;
    t.style.height = 'auto';
    t.style.height = `${Math.min(360, Math.max(104, t.scrollHeight))}px`;
  }, [note.content, note.collapsed]);

  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
    const at = toSurface(surface, e.clientX, e.clientY);
    drag.current = { dx: at.x - left, dy: at.y - note.y };
    setLifted(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const at = toSurface(surface, e.clientX, e.clientY);
    const x = Math.min(pageW - WIDTH - 8, Math.max(8, at.x - drag.current.dx));
    onChange({ x: x / pageW, y: Math.max(0, at.y - drag.current.dy) });
  };
  const up = () => {
    if (!drag.current) return;
    drag.current = null;
    setLifted(false);
    void onSave({ x: note.x, y: note.y });
  };

  if (note.collapsed) {
    return (
      <button type="button" onClick={() => { if (target) { thread!.end(); return; } onChange({ collapsed: false }); void onSave({ collapsed: false }); }}
        title={note.content.trim().slice(0, 80) || 'Note trống'} aria-label="Mở note"
        className="note-wiggle absolute z-[90] flex h-11 w-11 items-center justify-center rounded-2xl text-[22px] shadow-[0_8px_18px_-8px_rgb(0_0_0/0.4)] ring-2 ring-white/70 transition hover:scale-110"
        style={{ left: left + WIDTH - 44, top: note.y, background: paper.strip, rotate: `${tilt * 3}deg` }}>
        <span aria-hidden>{paper.emoji}</span>
      </button>
    );
  }

  return (
    <div onClickCapture={target ? e => { e.preventDefault(); e.stopPropagation(); thread!.end(); } : undefined}
      className={`note-paper note-tilt absolute z-[90] flex flex-col shadow-[0_20px_36px_-20px_rgb(0_0_0/0.5),0_2px_6px_-2px_rgb(0_0_0/0.15)] ${gone ? 'note-crumple' : 'sticky-note-in'} ${lifted ? 'note-lifted' : ''} ${target ? 'cursor-crosshair ring-4 ring-rose-400/60' : ''} ${thread?.drawing === note.id ? 'ring-4 ring-rose-500' : ''}`}
      style={{ left, top: note.y, width: WIDTH, color: paper.ink, ['--paper' as string]: paper.bg, ['--tape' as string]: paper.tape, ['--tilt' as string]: `${tilt}deg`, ['--tape-tilt' as string]: `${-tilt * 1.5}deg` }}>
      <span className="note-tape" aria-hidden />
      {/* The top of the sheet: drag it to move the note. */}
      <div onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        className="flex h-10 cursor-grab touch-none select-none items-end gap-1 rounded-t-[3px] px-2.5 pb-1 active:cursor-grabbing">
        <span className="flex items-center gap-1.5">
          {NOTE_COLORS.map(c => (
            <button key={c} type="button" aria-label={PAPER[c].name} title={PAPER[c].name} aria-pressed={c === note.color}
              onClick={() => { onChange({ color: c }); void onSave({ color: c }); }}
              className={`flex h-5 w-5 items-center justify-center rounded-full text-[13px] leading-none transition hover:-translate-y-0.5 hover:scale-125 ${c === note.color ? 'scale-110 bg-white/70 shadow-sm' : 'opacity-55 grayscale-[.3] hover:opacity-100 hover:grayscale-0'}`}>
              <span aria-hidden>{PAPER[c].emoji}</span>
            </button>
          ))}
        </span>
        <span className="ml-auto flex items-center">
          <span className="note-hand mr-1 text-[13px] opacity-55" aria-live="polite">
            {saved === 'saving' ? 'đang lưu…' : saved === 'saved' ? 'đã lưu ✓' : ''}
          </span>
          {thread && (
            <button type="button" aria-label="Nối sợi chỉ tới note khác" title="Nối sợi chỉ" aria-pressed={thread.drawing === note.id} onClick={thread.start}
              className={`flex h-6 w-6 items-center justify-center rounded-full transition hover:bg-black/10 ${thread.drawing === note.id ? 'bg-rose-500 text-white opacity-100' : 'opacity-50 hover:opacity-100'}`}><Spline size={13} /></button>
          )}
          <button type="button" aria-label="Thu gọn note" title="Thu gọn" onClick={() => { onChange({ collapsed: true }); void onSave({ collapsed: true }); }}
            className="flex h-6 w-6 items-center justify-center rounded-full opacity-50 transition hover:bg-black/10 hover:opacity-100"><Minus size={14} /></button>
          <button type="button" aria-label={confirm ? 'Bấm lần nữa để xoá' : 'Xoá note'} title={confirm ? 'Bấm lần nữa để xoá' : 'Xoá note'}
            onClick={() => (confirm ? (setGone(true), onDelete()) : (setConfirm(true), setTimeout(() => setConfirm(false), 2500)))}
            className={`flex h-6 items-center justify-center gap-1 rounded-full px-1.5 transition ${confirm ? 'bg-rose-500 text-white' : 'opacity-50 hover:bg-black/10 hover:opacity-100'}`}>
            <Trash2 size={13} />{confirm && <span className="note-hand text-[13px]">Vò bỏ?</span>}
          </button>
        </span>
      </div>
      <textarea ref={area} value={note.content} onChange={e => write(e.target.value)} maxLength={L.content}
        placeholder={prompt} aria-label="Nội dung note"
        className="note-hand w-full resize-none bg-transparent px-4 pb-6 pt-1 text-[19px] leading-[26px] outline-none placeholder:opacity-40"
        style={{ color: paper.ink, backgroundImage: 'repeating-linear-gradient(to bottom, transparent 0 25px, rgb(0 0 0 / .07) 25px 26px)', backgroundAttachment: 'local', backgroundPosition: '0 4px' }} />
    </div>
  );
}
