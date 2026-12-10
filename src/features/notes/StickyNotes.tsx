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
 * A board (Sổ note) is a frame of its own in the middle of its page, marked [data-note-board]: the notes are laid on it.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { usePathname, useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { RichText, insertInto } from './RichText';
import { EmotionButton } from './EmotionPicker';
import { Check, ChevronUp, FileInput, Loader2, Minus, MoreHorizontal, Scissors, Spline, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { getPagesAction, moveNoteToPageAction, type NoteThread } from './actions';
import { localStore, serverStore } from './boardStore';
import { play } from './sounds';
import { browserOnNotesHost, canonicalPath } from './host';
import type { BoardPage } from './lib';
import { ADD_NOTE_EVENT, ARRANGE_EVENT, GROUP_NUDGE_EVENT, type GroupNudge, MARKS_PICKED_EVENT, MARQUEE_EVENT, type MarqueeDetail, NOTES_PICK_EVENT, NOTES_COUNT_EVENT, NOTE_COLORS, NOTE_HEIGHT, NOTE_PROMPTS, NOTE_WIDTH, NOTE_WIDTHS, PAGE_NOTE_LIMITS as L, PAPER, TEXT_SIZES, arrange, linesStyle, lookClass, lookTilt, textSizeOf, type Arrangement, type NoteLook, type PageNote, THREAD_COLORS, THREAD_HEADS, THREAD_POINTS_MAX, THREAD_KINDS, THREAD_LINES, THREAD_WIDTHS, threadDash, threadHex, threadPx, type ThreadEnd, type ThreadHead, type ThreadStyle } from './lib';
import NoteAttach from './NoteAttach';
import LookSettings from './LookSettings';
import { MenuItem, NoteMenu, menuAtClick, useMenuButton, type MenuAt } from './NoteMenu';
import { DueBadge, DueInput } from './Due';
import { boardLeft, boardX } from './drawing';
import { mayStickOn } from './premium/plan';

// Everywhere a member works, save signing in and pages embedded elsewhere.
const HIDE_PATHS = ['/login', '/register', '/forgot-password', '/reset-password', '/onboarding', '/embed'];

/** Where notes are laid on this page: the document, or the box the page scrolls in. */
function findSurface(): HTMLElement | null {
  const marked = document.querySelector<HTMLElement>('[data-note-board]') ?? document.querySelector<HTMLElement>('[data-note-surface]');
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

/**
 * Whether the notes are on a board, where `x` is a fraction of its span in the middle (see BOARD_SPAN), not of its
 * width. One surface at a time: set when it is found, before its width is.
 */
let spanned = false;
/** A note's `x` in pixels from the left of the surface `w` wide, and back. */
const leftAt = (x: number, w: number) => (spanned ? boardLeft(x, w) : x * w);
const xAt = (left: number, w: number) => (spanned ? boardX(left, w) : left / w);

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
  // With Sổ note Premium (or role PREMIUM/ADMIN), on every page of the site and every board. On Free, the first board
  // only (premium/plan.ts). Someone using Sổ note anonymously has one board, kept in this browser: the same board.
  const premium = session?.user?.notesPremium === true;
  const local = status === 'unauthenticated' && pathname === '/notes/board';
  const onBoard = pathname === '/notes/board' || pathname.startsWith('/notes/board/');
  const allowed = local || (status === 'authenticated' && mayStickOn(pathname, premium) && !HIDE_PATHS.some(p => pathname.startsWith(p))
    // The notebook's list shows notes as cards; its board is where they are stuck.
    && pathname !== '/notes');
  const store = local ? localStore : serverStore;

  const [notes, setNotes] = useState<PageNote[]>([]);
  const [loaded, setLoaded] = useState(false);
  // Just after a page's notes came: they drop onto it one after another, from the top down.
  const [intro, setIntro] = useState(false);
  const router = useRouter();
  // In the notebook its sidebar counts the notes: it is brought up to date when one is stuck or thrown away.
  const recount = useCallback(() => { if (pathname.startsWith('/notes') && !local) router.refresh(); }, [pathname, router, local]);
  const [pageW, setPageW] = useState(0);
  const [fresh, setFresh] = useState<string | null>(null);
  const [surface, setSurface] = useState<HTMLElement | null>(null);
  // On a board, notes can be tied together with threads: the one a thread is being drawn from.
  const [threads, setThreads] = useState<NoteThread[]>([]);
  const [linking, setLinking] = useState<string | null>(null);
  // On a board, notes picked together by dragging a box over the bare board (Shift adds to them), and that box.
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  const [box, setBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  // How many marks of the board's drawing are picked (DrawLayer tells).
  const [marksPicked, setMarksPicked] = useState(0);

  // The surface is found again on each page, once it has rendered, and measured when it changes size.
  useEffect(() => {
    if (!allowed) return;
    let el: HTMLElement | null = null;
    const measure = () => { spanned = !!el?.hasAttribute('data-note-board'); setPageW(el ? el.clientWidth : document.documentElement.clientWidth); };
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
    queueMicrotask(() => live && setPicked(new Set()));
    store.notes(pathname).then(n => {
      if (!live) return;
      setNotes(n); setLoaded(true); setIntro(true);
      setTimeout(() => { if (live) setIntro(false); }, 1400);
    }).catch(() => {});
    if (onBoard) store.threads(pathname).then(t => { if (live) setThreads(t); }).catch(() => {});
    else queueMicrotask(() => live && setThreads([]));
    return () => { live = false; };
  }, [allowed, pathname, onBoard, store]);

  // Esc lets go of a thread being drawn.
  useEffect(() => {
    if (!linking) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setLinking(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [linking]);

  // A box dragged over the bare board picks the notes it touches; a click there lets them go; Esc too.
  useEffect(() => {
    if (!allowed || !onBoard) return;
    const host: HTMLElement = surface ?? document.body;
    let start: { x: number; y: number; cx: number; cy: number; add: boolean } | null = null;
    let on = false;
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || e.pointerType === 'touch') return;
      const t = e.target as HTMLElement;
      if (t.closest(NOT_BOARD)) return;
      start = { ...toSurface(surface, e.clientX, e.clientY), cx: e.clientX, cy: e.clientY, add: e.shiftKey || e.metaKey || e.ctrlKey };
    };
    const move = (e: PointerEvent) => {
      if (!start) return;
      const p = toSurface(surface, e.clientX, e.clientY);
      if (!on && Math.hypot(p.x - start.x, p.y - start.y) < 6) return;
      if (!on) { on = true; (document.activeElement as HTMLElement | null)?.blur?.(); document.body.style.userSelect = 'none'; }
      e.preventDefault();
      setBox({ x0: start.x, y0: start.y, x1: p.x, y1: p.y });
    };
    const up = (e: PointerEvent) => {
      if (!start) return;
      const s = start;
      start = null;
      if (!on) { if (!s.add) setPicked(new Set()); return; }
      on = false;
      document.body.style.userSelect = '';
      setBox(null);
      const p = toSurface(surface, e.clientX, e.clientY);
      const [l, r, t, b] = [Math.min(s.x, p.x), Math.max(s.x, p.x), Math.min(s.y, p.y), Math.max(s.y, p.y)];
      const hits = [...host.querySelectorAll<HTMLElement>('[data-sticky-id]')].filter(el => {
        const rect = el.getBoundingClientRect();
        const a = toSurface(surface, rect.left, rect.top);
        return a.x < r && a.x + rect.width > l && a.y < b && a.y + rect.height > t;
      }).map(el => el.dataset.stickyId!);
      setPicked(was => new Set(s.add ? [...was, ...hits] : hits));
      if (hits.length) play('stick');
      // The drawing on the board picks what is in the box, too.
      const detail: MarqueeDetail = { l: Math.min(s.cx, e.clientX), t: Math.min(s.cy, e.clientY), r: Math.max(s.cx, e.clientX), b: Math.max(s.cy, e.clientY), add: s.add };
      window.dispatchEvent(new CustomEvent(MARQUEE_EVENT, { detail }));
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setPicked(new Set()); };
    host.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('keydown', key);
    return () => {
      host.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('keydown', key);
      document.body.style.userSelect = '';
    };
  }, [allowed, onBoard, surface]);

  const tie = (toId: string) => {
    const fromId = linking;
    setLinking(null);
    if (fromId) void tieNotes(fromId, toId);
  };
  const tieNotes = async (fromId: string, toId: string, style?: Partial<ThreadStyle>) => {
    if (fromId === toId) return;
    // Two notes are tied once: a second thread between them is the same one.
    if (threads.some(t => (t.fromId === fromId && t.toId === toId) || (t.fromId === toId && t.toId === fromId))) return;
    const res = await store.link(fromId, toId, style);
    if (!res.ok) { toast.error(res.error); return; }
    play('thread');
    setThreads(ts => (ts.some(t => t.id === res.note.id) ? ts : [...ts, res.note]));
  };
  // A thread pulled from a note's knob: it follows the pointer, the note under it lights up, and let go there it is tied.
  // Let go without moving: the knob was clicked, and the next note clicked is tied (as 🧵 does).
  // Over a note, it snaps to the middle of the side nearest the pointer (`side`), or else to the side facing the first note.
  // It comes out of the side whose knob was pulled (`at`).
  const [pull, setPull] = useState<{ from: string; at: KnobSide; x: number; y: number; over: string | null; side: ThreadEnd | null; moved: boolean } | null>(null);
  const pulling = pull?.from ?? null;
  // The side pulled from, read when the thread is let go.
  const pullAt = useRef<KnobSide>('bottom');
  const startPull = (id: string, at: KnobSide, e: RPointerEvent<HTMLElement>) => {
    pullAt.current = at;
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    setLinking(null);
    setPull({ from: id, at, ...toSurface(surface, e.clientX, e.clientY), over: null, side: null, moved: false });
  };
  useEffect(() => {
    if (!pulling) return;
    const overAt = (e: PointerEvent) => { const id = noteAt(e); return id === pulling ? null : id; };
    const snapAt = (e: PointerEvent, id: string | null) => sideNear(e, id);
    const move = (e: PointerEvent) => {
      const over = overAt(e);
      setPull(p => p && { ...p, ...toSurface(surface, e.clientX, e.clientY), over, side: snapAt(e, over), moved: true });
    };
    const up = (e: PointerEvent) => {
      const to = overAt(e);
      const side = snapAt(e, to);
      setPull(p => {
        if (p && !p.moved && !to) queueMicrotask(() => setLinking(p.from));
        return null;
      });
      if (to) void tieNotes(pulling, to, { from: pullAt.current, ...(side && { to: side }) });
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setPull(null); };
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'crosshair';
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('keydown', key);
    return () => {
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('keydown', key);
    };
  // tieNotes reads the threads as they are when the pull ends.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pulling, surface]);

  // A thread's look or where it is tied: shown at once, then kept.
  const restyle = (id: string, p: Partial<ThreadStyle>, keep = true) => {
    setThreads(ts => ts.map(t => (t.id === id ? { ...t, style: { ...t.style, ...p } } : t)));
    if (keep) void store.restyle(id, p).then(res => { if (!res.ok) toast.error(res.error); });
  };
  // One end of a thread dragged to another note: tied there, at the side it was let go on.
  const retie = async (id: string, which: 'from' | 'to', noteId: string, at: ThreadEnd) => {
    const was = threads.find(t => t.id === id);
    if (!was) return;
    setThreads(ts => ts.map(t => (t.id === id ? { ...t, [which === 'from' ? 'fromId' : 'toId']: noteId, style: { ...t.style, [which]: at } } : t)));
    const res = await store.retie(id, which, noteId, at);
    if (!res.ok) { toast.error(res.error); setThreads(ts => ts.map(t => (t.id === id ? was : t))); return; }
    play('thread');
    setThreads(ts => ts.map(t => (t.id === id ? res.note : t)));
  };
  const cut = async (id: string) => {
    setThreads(ts => ts.filter(t => t.id !== id));
    const res = await store.unlink(id);
    if (!res.ok) toast.error(res.error);
  };

  const add = useCallback(async () => {
    // A status board takes cards in its lanes, not notes floating over it: it answers the same shortcut itself.
    if (!allowed || document.querySelector('[data-note-lanes],[data-note-calendar]')) return;
    const w = surface ? surface.clientWidth : document.documentElement.clientWidth;
    // In view, a little right of the middle, staggered so notes stuck one after another don't hide each other.
    const k = notes.length % 5;
    const top = surface ? Math.max(0, -surface.getBoundingClientRect().top) : 0;
    const view = surface ? Math.min(surface.clientHeight, window.innerHeight) : window.innerHeight;
    const x = xAt(Math.min(w - NOTE_WIDTH.usual - 16, w / 2 + 40 + k * 44), w);
    const y = (surface ? surface.scrollTop + top : window.scrollY) + view * 0.2 + k * 38;
    const res = await store.create({ path: pathname, x, y, color: NOTE_COLORS[notes.length % NOTE_COLORS.length] });
    if (!res.ok) { toast.error(res.error); return; }
    setNotes(ns => [...ns, res.note]);
    setFresh(res.note.id);
    play('stick');
    recount();
  }, [allowed, notes.length, pathname, surface, recount, store]);

  useEffect(() => {
    const onAdd = () => { void add(); };
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'm') { e.preventDefault(); void add(); }
    };
    window.addEventListener(ADD_NOTE_EVENT, onAdd);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener(ADD_NOTE_EVENT, onAdd); window.removeEventListener('keydown', onKey); };
  }, [add]);

  // A board's notes laid out again (its settings asked): heights as they are drawn now.
  useEffect(() => {
    if (!onBoard || !pageW) return;
    const on = (e: Event) => {
      const how = (e as CustomEvent<Arrangement>).detail;
      const heights = new Map([...document.querySelectorAll<HTMLElement>('[data-sticky-id]')].map(el => [el.dataset.stickyId!, el.offsetHeight]));
      const moves = arrange(notes.map(n => ({ ...n, width: n.collapsed ? 44 : n.width, height: heights.get(n.id) ?? 180 })), how, pageW);
      // Laid out across the board as it is on this screen, kept as places on its span.
      for (const m of moves) m.x = xAt(m.x * pageW, pageW);
      const at = new Map(moves.map(m => [m.id, m]));
      setNotes(ns => ns.map(n => (at.has(n.id) ? { ...n, x: at.get(n.id)!.x, y: at.get(n.id)!.y } : n)));
      play('stick');
      void store.move(moves).then(res => { if (!res.ok) toast.error(res.error); });
    };
    window.addEventListener(ARRANGE_EVENT, on);
    return () => window.removeEventListener(ARRANGE_EVENT, on);
  }, [onBoard, pageW, notes, store]);

  useEffect(() => {
    if (loaded) window.dispatchEvent(new CustomEvent(NOTES_COUNT_EVENT, { detail: notes.length }));
  }, [loaded, notes.length]);
  const patch = (id: string, p: Partial<PageNote>) => setNotes(ns => ns.map(n => (n.id === id ? { ...n, ...p } : n)));
  const save = async (id: string, p: Partial<Pick<PageNote, 'content' | 'color' | 'x' | 'y' | 'collapsed' | 'width' | 'textSize'>>) => {
    const res = await store.update(id, p);
    if (!res.ok) toast.error(res.error);
    return res.ok;
  };
  const remove = async (id: string) => {
    // Crumpled away first, then gone, with its threads.
    play('remove');
    await new Promise(r => setTimeout(r, 300));
    setNotes(ns => ns.filter(n => n.id !== id));
    setThreads(ts => ts.filter(t => t.fromId !== id && t.toId !== id));
    const res = await store.remove(id);
    if (!res.ok) toast.error(res.error);
    recount();
  };

  // To another page of the board: it leaves this one, threads and all.
  const toPage = async (id: string, to: BoardPage) => {
    play('remove');
    setNotes(ns => ns.filter(n => n.id !== id));
    setThreads(ts => ts.filter(t => t.fromId !== id && t.toId !== id));
    const res = await moveNoteToPageAction(id, to.path);
    if (res.ok) toast.success(`Đã chuyển note sang ${to.name}`); else toast.error(res.error);
    recount();
  };

  // The picked notes, done to all at once: moved together, recoloured, given a deadline, folded, thrown away.
  const leftOf = (n: PageNote) => Math.min(pageW - n.width - 8, Math.max(8, leftAt(n.x, pageW)));
  const shiftPicked = (ns: PageNote[], dx: number, dy: number) =>
    ns.map(n => (picked.has(n.id) ? { ...n, x: xAt(Math.min(pageW - n.width - 8, Math.max(8, leftOf(n) + dx)), pageW), y: Math.max(0, n.y + dy) } : n));
  const groupMove = (id: string, left: number, y: number) => {
    const me = notes.find(n => n.id === id);
    if (!me) return;
    const dx = left - leftOf(me), dy = y - me.y;
    if (!dx && !dy) return;
    setNotes(ns => shiftPicked(ns, dx, dy));
    const step: GroupNudge = { from: 'notes', dx, dy };
    window.dispatchEvent(new CustomEvent(GROUP_NUDGE_EVENT, { detail: step }));
  };
  const savePicked = (ns: PageNote[]) => {
    const moves = ns.filter(n => picked.has(n.id)).map(n => ({ id: n.id, x: n.x, y: n.y }));
    if (moves.length) void store.move(moves).then(res => { if (!res.ok) toast.error(res.error); });
  };
  const groupDone = () => {
    savePicked(notes);
    const end: GroupNudge = { from: 'notes', dx: 0, dy: 0, done: true };
    window.dispatchEvent(new CustomEvent(GROUP_NUDGE_EVENT, { detail: end }));
  };
  // The other way: the drawing's picked marks dragged (or a box drawn with its picking tool), the notes follow.
  const latest = useRef({ notes, shiftPicked, savePicked });
  useEffect(() => { latest.current = { notes, shiftPicked, savePicked }; });
  useEffect(() => {
    if (!onBoard) return;
    const nudge = (e: Event) => {
      const d = (e as CustomEvent<GroupNudge>).detail;
      if (d.from !== 'marks') return;
      if (d.done) latest.current.savePicked(latest.current.notes);
      else setNotes(ns => latest.current.shiftPicked(ns, d.dx, d.dy));
    };
    const pick = (e: Event) => {
      const d = (e as CustomEvent<MarqueeDetail>).detail;
      const hits = [...document.querySelectorAll<HTMLElement>('[data-sticky-id]')].filter(el => {
        const r = el.getBoundingClientRect();
        return r.left < d.r && r.right > d.l && r.top < d.b && r.bottom > d.t;
      }).map(el => el.dataset.stickyId!);
      setPicked(was => new Set(d.add ? [...was, ...hits] : hits));
      if (hits.length) play('stick');
    };
    const count = (e: Event) => setMarksPicked((e as CustomEvent<number>).detail);
    window.addEventListener(GROUP_NUDGE_EVENT, nudge);
    window.addEventListener(NOTES_PICK_EVENT, pick);
    window.addEventListener(MARKS_PICKED_EVENT, count);
    return () => { window.removeEventListener(GROUP_NUDGE_EVENT, nudge); window.removeEventListener(NOTES_PICK_EVENT, pick); window.removeEventListener(MARKS_PICKED_EVENT, count); };
  }, [onBoard]);
  const bulk = (p: Partial<PageNote>) => {
    const ids = notes.filter(n => picked.has(n.id)).map(n => n.id);
    setNotes(ns => ns.map(n => (picked.has(n.id) ? { ...n, ...p } : n)));
    void Promise.all(ids.map(id => store.update(id, p))).then(rs => { const bad = rs.find(r => !r.ok); if (bad && !bad.ok) toast.error(bad.error); });
  };
  const removePicked = async () => {
    const ids = new Set(notes.filter(n => picked.has(n.id)).map(n => n.id));
    play('remove');
    setPicked(new Set());
    setNotes(ns => ns.filter(n => !ids.has(n.id)));
    setThreads(ts => ts.filter(t => !ids.has(t.fromId) && !ids.has(t.toId)));
    const rs = await Promise.all([...ids].map(id => store.remove(id)));
    const bad = rs.find(r => !r.ok);
    if (bad && !bad.ok) toast.error(bad.error); else toast.success(`Đã xoá ${ids.size} note`);
    recount();
  };
  const pickedNotes = notes.filter(n => picked.has(n.id));
  // A drag of a picked note takes the other picked notes along, and the picked marks of the drawing.
  const grouped = pickedNotes.length > 1 || marksPicked > 0;
  // On a board, the note clicked last: its settings stand in the panel at the top right. A press off it (and off the
  // panel) lets it go, as Esc does.
  const [inspected, setInspected] = useState<string | null>(null);
  useEffect(() => {
    if (!onBoard) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Element;
      if (t.closest?.('[data-inspector], [role="menu"], [role="dialog"]')) return;
      setInspected(t.closest?.<HTMLElement>('[data-sticky-id]')?.dataset.stickyId ?? null);
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setInspected(null); };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', key); };
  }, [onBoard]);
  // Delete (or Backspace) throws away the notes picked, unless it is typed somewhere.
  useEffect(() => {
    if (!picked.size) return;
    const key = (e: KeyboardEvent) => {
      if ((e.key !== 'Delete' && e.key !== 'Backspace') || isTyping(e)) return;
      e.preventDefault();
      void removePicked();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  // The order they drop in: from the top of the page down, left to right on a row.
  const dropOrder = new Map([...notes].sort((a, b) => a.y - b.y || a.x - b.x).map((n, i) => [n.id, i]));
  // The notes' heights as drawn: threads tied to a side follow it.
  const heights = useNoteHeights(onBoard ? notes : [], pageW);

  if (!allowed || !pageW || notes.length === 0) return null;
  return createPortal(
    <div aria-label="Note của bạn trên trang này">
      {onBoard && threads.length > 0 && <Threads threads={threads} notes={notes} pageW={pageW} heights={heights} onCut={cut} onStyle={restyle} onRetie={(id, w, n, at) => void retie(id, w, n, at)} />}
      {pull && <PullingThread from={notes.find(n => n.id === pull.from)} over={notes.find(n => n.id === pull.over)} pull={pull} pageW={pageW} heights={heights} />}
      {notes.map(n => (
        <Note key={n.id} note={n} pageW={pageW} surface={surface} autoFocus={fresh === n.id} enter={intro ? Math.min(dropOrder.get(n.id) ?? 0, 14) * 45 : undefined}
          onChange={p => patch(n.id, p)} onSave={p => save(n.id, p)} onDelete={() => remove(n.id)} picked={picked.has(n.id)}
          group={picked.has(n.id) && grouped ? { move: (left, y) => groupMove(n.id, left, y), done: groupDone } : undefined}
          thread={onBoard ? { drawing: linking, start: () => setLinking(l => (l === n.id ? null : n.id)), end: () => tie(n.id), pull: (at, e) => startPull(n.id, at, e), hot: pull?.over === n.id, pulling: !!pull } : undefined}
          pageMove={onBoard && !local ? { here: pathname, to: p => void toPage(n.id, p) } : undefined}
          inspect={onBoard ? { on: inspected === n.id, open: () => setInspected(n.id), close: () => setInspected(null) } : undefined} />
      ))}
      {box && (
        <div aria-hidden className="pointer-events-none absolute z-[97] rounded-md border-2 border-sky-500/80 bg-sky-400/15"
          style={{ left: Math.min(box.x0, box.x1), top: Math.min(box.y0, box.y1), width: Math.abs(box.x1 - box.x0), height: Math.abs(box.y1 - box.y0) }} />
      )}
      {pickedNotes.length > 0 && !linking && (
        <PickedBar notes={pickedNotes} mid={surface ? surface.getBoundingClientRect().left + pageW / 2 : null} onColor={color => bulk({ color })} onDue={due => bulk({ due })}
          onFold={() => { bulk({ collapsed: !pickedNotes.every(n => n.collapsed) }); }}
          onDelete={() => void removePicked()} onClear={() => setPicked(new Set())} />
      )}
      {linking && (
        <div className="note-hand fixed bottom-6 left-1/2 z-[120] -translate-x-1/2 rounded-full bg-zinc-900/90 px-5 py-2.5 text-[17px] text-white shadow-lg">
          🧵 Bấm vào một note khác để nối · <button type="button" className="underline" onClick={() => setLinking(null)}>thôi</button>
        </div>
      )}
    </div>,
    surface ?? document.body,
  );
}

/** What is not the bare board: a box can't start on a note, a control, a menu, the drawing or the board's own bars. */
const NOT_BOARD = '[data-sticky-id], button, a, input, textarea, select, label, [contenteditable="true"], [role="toolbar"], [role="dialog"], [role="menu"], header, nav, form, svg, [data-label], .notes-popover, [data-no-marquee]';

/** What can be done to the notes picked together: shown at the foot of the board while there are some (over the drawing's tools when they are open). */
function PickedBar({ notes, mid, onColor, onDue, onFold, onDelete, onClear }: {
  notes: PageNote[];
  /** The middle of the board in the window, which it is held under (not the window's, which has the sidebar in it). */
  mid: number | null;
  onColor: (c: PageNote['color']) => void; onDue: (due: string | null) => void; onFold: () => void; onDelete: () => void; onClear: () => void;
}) {
  const [sure, setSure] = useState(false);
  useEffect(() => { if (!sure) return; const t = setTimeout(() => setSure(false), 2500); return () => clearTimeout(t); }, [sure]);
  const dues = new Set(notes.map(n => n.due ?? ''));
  const folded = notes.every(n => n.collapsed);
  return (
    <div role="toolbar" aria-label={`${notes.length} note đã chọn`} data-no-marquee style={mid === null ? undefined : { left: mid }}
      className="notes-picked-bar sticky-note-in fixed bottom-6 left-1/2 z-[120] flex max-w-[calc(100vw-1.5rem)] -translate-x-1/2 flex-wrap items-center gap-1.5 rounded-2xl bg-white px-3 py-2 text-zinc-800 shadow-[0_24px_48px_-20px_rgb(0_0_0/0.5)] ring-1 ring-black/10 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-white/10">
      <span className="note-hand mr-1 whitespace-nowrap text-[17px]">✋ {notes.length} tờ</span>
      <span className="flex items-center gap-0.5 border-l border-black/10 pl-2 dark:border-white/10">
        {NOTE_COLORS.map(c => (
          <button key={c} type="button" onClick={() => onColor(c)} title={PAPER[c].name} aria-label={PAPER[c].name}
            className="flex h-7 w-7 items-center justify-center rounded-full text-[14px] ring-1 ring-black/10 transition hover:scale-110" style={{ background: PAPER[c].bg }}>
            <span aria-hidden>{PAPER[c].emoji}</span>
          </button>
        ))}
      </span>
      <span className="border-l border-black/10 pl-2 dark:border-white/10">
        <DueInput compact value={dues.size === 1 ? [...dues][0] || null : null} onChange={onDue} />
      </span>
      <span className="flex items-center gap-0.5 border-l border-black/10 pl-2 dark:border-white/10">
        <button type="button" onClick={onFold} title={folded ? 'Mở hết ra' : 'Thu gọn hết'} className="flex h-7 items-center gap-1 rounded-full px-2.5 text-[12.5px] transition hover:bg-black/5 dark:hover:bg-white/10">
          <Minus size={14} />{folded ? 'Mở ra' : 'Thu gọn'}
        </button>
        <button type="button" onClick={() => (sure ? onDelete() : setSure(true))} title={sure ? 'Bấm lần nữa để xoá' : 'Xoá các note đã chọn'}
          className={`flex h-7 items-center gap-1 rounded-full px-2.5 text-[12.5px] transition ${sure ? 'bg-rose-600 text-white' : 'text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10'}`}>
          <Trash2 size={14} />{sure ? `Xoá ${notes.length} tờ?` : 'Xoá'}
        </button>
        <button type="button" onClick={onClear} title="Bỏ chọn (Esc)" aria-label="Bỏ chọn" className="ml-0.5 rounded-full p-1.5 opacity-60 transition hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10">
          <X size={15} />
        </button>
      </span>
    </div>
  );
}

/** Where a note's thread is tied: its pin at the top middle, or the middle of its tab when folded. */
function anchorOf(n: PageNote, pageW: number) {
  const left = Math.min(pageW - n.width - 8, Math.max(8, leftAt(n.x, pageW)));
  return n.collapsed ? { x: left + n.width - 22, y: n.y + 22 } : { x: left + n.width / 2, y: n.y + 4 };
}

/**
 * A thread being pulled from a note: from the side whose knob was pulled, dashed, to the pointer. Over another
 * note it snaps: to the middle of the side the pointer is near, or else to the side facing the first note; that
 * note's four tie points show, the one taken larger.
 */
function PullingThread({ from, over, pull, pageW, heights }: {
  from?: PageNote; over?: PageNote; pull: { at: KnobSide; x: number; y: number; side: ThreadEnd | null }; pageW: number; heights: ReadonlyMap<string, number>;
}) {
  if (!from) return null;
  // Out of the side whose knob was pulled.
  const p = endOf(from, pull.at, over ?? from, pageW, heights);
  const q = over ? endOf(over, pull.side ?? 'auto', from, pageW, heights) : { x: pull.x, y: pull.y, side: 'v' as const };
  const { d } = threadPath('curve', p, q);
  const spots = over ? TIE_SPOTS.map(s => endOf(over, s.key, from, pageW, heights)) : [];
  return (
    <svg className="pointer-events-none absolute left-0 top-0 z-[99] overflow-visible" width={1} height={1} aria-hidden>
      {spots.map((s, i) => {
        const taken = Math.abs(s.x - q.x) < 0.5 && Math.abs(s.y - q.y) < 0.5;
        return <circle key={i} cx={s.x} cy={s.y} r={taken ? 7 : 4.5} fill={taken ? '#d6336c' : '#fff'} stroke="#d6336c" strokeWidth={2} />;
      })}
      <path d={d} fill="none" stroke="#d6336c" strokeWidth={2.6} strokeLinecap="round" strokeDasharray={over ? undefined : '7 6'} />
      <circle cx={p.x} cy={p.y} r={4} fill="#d6336c" />
      {!over && <circle cx={q.x} cy={q.y} r={5} fill="#d6336c" stroke="#fff" strokeWidth={2} />}
    </svg>
  );
}

/** Where the panel was dragged to (left, top in the window), and whether it was made small: kept on this device. */
const INSPECTOR_PREFS = 'lenote:inspector';
type InspectorPrefs = { x?: number; y?: number; mini?: boolean };
function inspectorPrefs(): InspectorPrefs {
  try { return JSON.parse(localStorage.getItem(INSPECTOR_PREFS) ?? '{}') as InspectorPrefs; } catch { return {}; }
}
function keepInspectorPrefs(p: InspectorPrefs) {
  try { localStorage.setItem(INSPECTOR_PREFS, JSON.stringify({ ...inspectorPrefs(), ...p })); } catch { /* full or blocked */ }
}

/**
 * The panel of the settings of what is picked on the board. It stands at the top right, under the board's buttons;
 * when what is picked is under it there, it stands at the top left instead. Its title bar dragged, it goes where it
 * is put and stays there (double-clicked: back to its place); its ⌃ makes it small, its title bar alone.
 */
function Inspector({ title, icon, onClose, target, children, ...rest }: {
  title: string; icon: React.ReactNode; onClose: () => void; children: React.ReactNode;
  /** Where what is picked is in the window, to keep out of its way. */
  target: () => DOMRect | null;
} & Record<`data-${string}`, boolean>) {
  const box = useRef<HTMLElement>(null);
  const [mini, setMini] = useState(() => !!inspectorPrefs().mini);
  const [, setPlaced] = useState(0);
  const grab = useRef<{ dx: number; dy: number } | null>(null);
  const put = (el: HTMLElement, x: number, y: number) => {
    const cx = Math.max(8, Math.min(x, window.innerWidth - el.offsetWidth - 8)), cy = Math.max(8, Math.min(y, window.innerHeight - 48));
    el.style.left = `${cx}px`; el.style.top = `${cy}px`; el.style.right = 'auto';
    el.style.maxHeight = `${window.innerHeight - cy - 16}px`;
    return { x: cx, y: cy };
  };
  // Placed before it is painted: where it was put, or at the top right, or the top left when that hides what is picked.
  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    const p = inspectorPrefs();
    if (p.x !== undefined && p.y !== undefined) { put(el, p.x, p.y); return; }
    el.style.left = ''; el.style.top = ''; el.style.right = ''; el.style.maxHeight = '';
    const r = el.getBoundingClientRect(), t = target();
    if (t && t.left < r.right && t.right > r.left && t.top < r.bottom && t.bottom > r.top) {
      const page = document.querySelector('[data-note-surface]')?.getBoundingClientRect();
      el.style.left = `${(page?.left ?? 0) + 20}px`; el.style.right = 'auto';
    }
  });
  return createPortal(
    <aside ref={box} {...rest} data-inspector data-no-marquee aria-label={`Thuộc tính ${title.toLowerCase()}`} onContextMenu={e => e.preventDefault()}
      className="notes-popover sticky-note-in fixed right-5 top-[calc(var(--notes-head)+5.25rem)] z-[120] flex max-h-[calc(100dvh-var(--notes-head)-7rem)] w-[248px] flex-col overflow-hidden rounded-2xl bg-white text-zinc-800 shadow-[0_24px_48px_-20px_rgb(0_0_0/0.5)] ring-1 ring-black/10 md:right-12 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-white/10">
      <div className={`flex cursor-move touch-none select-none items-center justify-between gap-1 px-3 py-2 ${mini ? '' : 'border-b border-black/[0.06] dark:border-white/10'}`}
        title="Kéo để dời · bấm đúp để về chỗ cũ"
        onPointerDown={e => {
          if (e.button !== 0 || (e.target as Element).closest('button') || !box.current) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const r = box.current.getBoundingClientRect();
          grab.current = { dx: e.clientX - r.left, dy: e.clientY - r.top };
        }}
        onPointerMove={e => { if (grab.current && box.current) put(box.current, e.clientX - grab.current.dx, e.clientY - grab.current.dy); }}
        onPointerUp={() => {
          const el = box.current; if (!grab.current || !el) return;
          grab.current = null;
          keepInspectorPrefs({ x: parseFloat(el.style.left), y: parseFloat(el.style.top) });
        }}
        onDoubleClick={e => { if ((e.target as Element).closest('button')) return; keepInspectorPrefs({ x: undefined, y: undefined }); setPlaced(n => n + 1); }}>
        <span className="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold">{icon}{title}</span>
        <span className="flex shrink-0 items-center">
          <button type="button" onClick={() => { keepInspectorPrefs({ mini: !mini }); setMini(!mini); }} title={mini ? 'Mở rộng' : 'Thu nhỏ'} aria-label={mini ? 'Mở rộng bảng thuộc tính' : 'Thu nhỏ bảng thuộc tính'} aria-expanded={!mini}
            className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-500 transition hover:bg-black/5 hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-zinc-100">
            <ChevronUp size={14} className={`transition-transform ${mini ? 'rotate-180' : ''}`} />
          </button>
          <button type="button" onClick={onClose} title="Bỏ chọn (Esc)" aria-label="Bỏ chọn"
            className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-500 transition hover:bg-black/5 hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-zinc-100"><X size={14} /></button>
        </span>
      </div>
      {!mini && <div className="space-y-2.5 overflow-y-auto p-2.5">{children}</div>}
    </aside>,
    document.body,
  );
}

/** A key pressed while writing (in a field, or a note's text): not a command to the board. */
function isTyping(e: KeyboardEvent) {
  return !!(e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"], [contenteditable="plaintext-only"]');
}

/** The note under the pointer, if any (whatever is drawn over it). */
function noteAt(e: { clientX: number; clientY: number }): string | null {
  for (const el of document.elementsFromPoint(e.clientX, e.clientY)) {
    const id = (el as HTMLElement).closest?.<HTMLElement>('[data-sticky-id]')?.dataset.stickyId;
    if (id) return id;
  }
  return null;
}
/** The tie point on a note the pointer is near (within a finger's width), if any: where a thread snaps to. */
function sideNear(e: { clientX: number; clientY: number }, id: string | null): ThreadEnd | null {
  const el = id ? document.querySelector<HTMLElement>(`[data-sticky-id="${CSS.escape(id)}"]`) : null;
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const box = { x: r.left, y: r.top, w: r.width, h: r.height };
  const [key, dist] = TIE_SPOTS.map(s => { const p = spotOn(box, s); return [s.key, Math.hypot(e.clientX - p.x, e.clientY - p.y)] as const; }).sort((a, b) => a[1] - b[1])[0];
  return dist <= 36 ? key : null;
}

/** The sides of a note a thread can be pulled from, and where each knob sits. */
type KnobSide = 'top' | 'right' | 'bottom' | 'left';
/**
 * Each knob shows only when the pointer comes near the middle of its side: it waits in a zone there, mostly outside
 * the sheet (8px of it over the sheet's edge), the knob itself centred on the edge.
 */
const KNOBS: { side: KnobSide; name: string; zone: string }[] = [
  { side: 'top', name: 'trên', zone: '-top-5 left-1/2 h-7 w-16 -translate-x-1/2 items-start justify-center pt-[13px]' },
  { side: 'right', name: 'phải', zone: '-right-5 top-1/2 h-16 w-7 -translate-y-1/2 items-center justify-start pl-px' },
  { side: 'bottom', name: 'dưới', zone: '-bottom-5 left-1/2 h-7 w-16 -translate-x-1/2 items-start justify-center pt-px' },
  { side: 'left', name: 'trái', zone: '-left-5 top-1/2 h-16 w-7 -translate-y-1/2 items-center justify-start pl-[13px]' },
];

/** A note's box on the board: where it is drawn, folded to a tab or open (its height as drawn now). */
function boxOf(n: PageNote, pageW: number, heights: ReadonlyMap<string, number>) {
  const left = Math.min(pageW - n.width - 8, Math.max(8, leftAt(n.x, pageW)));
  return n.collapsed ? { x: left + n.width - 44, y: n.y, w: 44, h: 44 } : { x: left, y: n.y, w: n.width, h: heights.get(n.id) ?? 180 };
}

/** Where a thread is tied on a note: its pin, the middle of a side, or ("auto") the side facing the other note. */
function endOf(n: PageNote, end: ThreadEnd, other: PageNote, pageW: number, heights: ReadonlyMap<string, number>): { x: number; y: number; side: 'v' | 'h' } {
  const b = boxOf(n, pageW, heights);
  let at: ThreadEnd = end;
  if (at === 'auto') {
    const o = boxOf(other, pageW, heights);
    const dx = (o.x + o.w / 2) - (b.x + b.w / 2), dy = (o.y + o.h / 2) - (b.y + b.h / 2);
    at = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'bottom' : 'top');
  }
  if (at === 'pin') return n.collapsed ? { x: b.x + b.w / 2, y: b.y + 22, side: 'v' } : { ...anchorOf(n, pageW), side: 'v' };
  const s = TIE_SPOTS.find(x => x.key === at) ?? TIE_SPOTS[1];
  return spotOn(b, s);
}

/** The points a thread is tied at on a note: on each side, its middle and a quarter of the way in from each end. */
const TIE_SPOTS: { key: ThreadEnd; side: 'top' | 'right' | 'bottom' | 'left'; f: number }[] = (['top', 'right', 'bottom', 'left'] as const)
  .flatMap(side => [{ key: `${side}-1` as ThreadEnd, side, f: 0.25 }, { key: side as ThreadEnd, side, f: 0.5 }, { key: `${side}-3` as ThreadEnd, side, f: 0.75 }]);
/** Where a tie point is on a box (x, y, w, h), and which way it faces: up or down (v), or to a side (h). */
function spotOn(b: { x: number; y: number; w: number; h: number }, s: { side: 'top' | 'right' | 'bottom' | 'left'; f: number }): End {
  if (s.side === 'top') return { x: b.x + b.w * s.f, y: b.y, side: 'v' };
  if (s.side === 'bottom') return { x: b.x + b.w * s.f, y: b.y + b.h, side: 'v' };
  if (s.side === 'left') return { x: b.x, y: b.y + b.h * s.f, side: 'h' };
  return { x: b.x + b.w, y: b.y + b.h * s.f, side: 'h' };
}

type End = { x: number; y: number; side: 'v' | 'h' };

/**
 * A thread's line from one end to the other, as its kind draws it and as far as it was bent, and the point in its
 * middle (where its handle sits, and its panel opens). Bent, a curve passes through that point; an elbow's middle
 * stretch moves off the halfway line.
 */
function threadPath(kind: ThreadStyle['kind'], p: End, q: { x: number; y: number }, bend: number | null = null) {
  const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
  if (kind === 'elbow') {
    // Out of the first note the way its side faces, across, and into the other.
    if (p.side === 'h') { const mx = mid.x + (bend ?? 0); return { d: `M ${p.x} ${p.y} H ${mx} V ${q.y} H ${q.x}`, mx, my: mid.y }; }
    const my = mid.y + (bend ?? 0);
    return { d: `M ${p.x} ${p.y} V ${my} H ${q.x} V ${q.y}`, mx: mid.x, my };
  }
  if (kind === 'straight' && bend === null) return { d: `M ${p.x} ${p.y} L ${q.x} ${q.y}`, mx: mid.x, my: mid.y };
  let c: { x: number; y: number };
  if (bend === null) c = { x: mid.x, y: mid.y + 30 + Math.hypot(q.x - p.x, q.y - p.y) * 0.12 };
  else {
    const [nx, ny] = normalOf(p, q);
    c = { x: mid.x + 2 * nx * bend, y: mid.y + 2 * ny * bend };
  }
  return { d: `M ${p.x} ${p.y} Q ${c.x} ${c.y} ${q.x} ${q.y}`, mx: (p.x + 2 * c.x + q.x) / 4, my: (p.y + 2 * c.y + q.y) / 4 };
}
/** The unit normal to the line from p to q (to its left). */
function normalOf(p: { x: number; y: number }, q: { x: number; y: number }): [number, number] {
  const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy) || 1;
  return [-dy / len, dx / len];
}
/** How far a thread is bent for its handle to be at h: the inverse of threadPath. */
function bendFor(kind: ThreadStyle['kind'], p: End, q: { x: number; y: number }, h: { x: number; y: number }) {
  const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
  if (kind === 'elbow') return Math.round(p.side === 'h' ? h.x - mid.x : h.y - mid.y);
  const [nx, ny] = normalOf(p, q);
  return Math.round((h.x - mid.x) * nx + (h.y - mid.y) * ny);
}

type Pt = { x: number; y: number };
/**
 * The points a thread is drawn through, on the board: from where they are kept (along the line between its ends, and
 * off it). A curve bent by its one handle before there were points is drawn through its middle.
 */
function wayPoints(st: ThreadStyle, p: Pt, q: Pt): Pt[] {
  if (st.kind === 'elbow') return [];
  const kept: [number, number][] = st.points.length ? st.points : st.bend !== null ? [[0.5, st.bend]] : [];
  const [nx, ny] = normalOf(p, q);
  return kept.map(([t, d]) => ({ x: p.x + t * (q.x - p.x) + d * nx, y: p.y + t * (q.y - p.y) + d * ny }));
}
/** The points a thread is drawn through, as kept (the inverse of wayPoints). */
function keptPoints(st: ThreadStyle): [number, number][] {
  return st.points.length ? st.points : st.kind !== 'elbow' && st.bend !== null ? [[0.5, st.bend]] : [];
}
function keptPoint(p: Pt, q: Pt, h: Pt): [number, number] {
  const dx = q.x - p.x, dy = q.y - p.y, len2 = dx * dx + dy * dy || 1;
  const [nx, ny] = normalOf(p, q);
  return [Math.round((((h.x - p.x) * dx + (h.y - p.y) * dy) / len2) * 1e4) / 1e4, Math.round((h.x - p.x) * nx + (h.y - p.y) * ny)];
}
/**
 * A thread through points: smoothly (a Catmull-Rom spline, as cubic Béziers) for a curve, or straight from one to the
 * next; and the middle of each stretch between two of them (where a point can be pulled out).
 */
function throughPath(kind: ThreadStyle['kind'], all: Pt[]) {
  let d = `M ${all[0].x} ${all[0].y}`;
  const mids: Pt[] = [];
  for (let i = 0; i < all.length - 1; i++) {
    const a = all[i], b = all[i + 1];
    if (kind === 'straight') { d += ` L ${b.x} ${b.y}`; mids.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }); continue; }
    const before = all[i - 1] ?? a, after = all[i + 2] ?? b;
    const c1 = { x: a.x + (b.x - before.x) / 6, y: a.y + (b.y - before.y) / 6 };
    const c2 = { x: b.x - (after.x - a.x) / 6, y: b.y - (after.y - a.y) / 6 };
    d += ` C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${b.x} ${b.y}`;
    mids.push({ x: (a.x + 3 * c1.x + 3 * c2.x + b.x) / 8, y: (a.y + 3 * c1.y + 3 * c2.y + b.y) / 8 });
  }
  return { d, mids };
}

/** What a thread ends in, as an SVG marker (the same shape serves both ends: it turns to face out). */
function HeadMarker({ id, head, hex }: { id: string; head: ThreadHead; hex: string }) {
  if (head === 'none') return null;
  const ref = head === 'dot' || head === 'bar' ? 5 : head === 'diamond' ? 9 : 8.5;
  return (
    <marker id={id} viewBox="0 0 10 10" refX={ref} refY="5" markerWidth="4.5" markerHeight="4.5" orient="auto-start-reverse">
      {head === 'triangle' && <path d="M 0 0 L 10 5 L 0 10 z" fill={hex} />}
      {head === 'open' && <path d="M 1 1 L 9 5 L 1 9" fill="none" stroke={hex} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />}
      {head === 'dot' && <circle cx="5" cy="5" r="3.6" fill={hex} />}
      {head === 'diamond' && <path d="M 0 5 L 5 1.5 L 10 5 L 5 8.5 z" fill={hex} />}
      {head === 'bar' && <path d="M 5 .5 V 9.5" stroke={hex} strokeWidth={2.2} strokeLinecap="round" />}
    </marker>
  );
}

/** The notes' heights as drawn, kept up to date as they grow and shrink: a thread tied to a side follows it. */
function useNoteHeights(notes: PageNote[], pageW: number) {
  const [heights, setHeights] = useState<ReadonlyMap<string, number>>(() => new Map());
  // Looked for again when the notes change, and once the page is measured (the notes are drawn only then).
  const ids = `${pageW > 0}|` + notes.map(n => `${n.id}:${n.collapsed}`).join();
  useEffect(() => {
    const ro = new ResizeObserver(() => {
      const m = new Map<string, number>();
      for (const el of document.querySelectorAll<HTMLElement>('[data-sticky-id]')) m.set(el.dataset.stickyId!, el.offsetHeight);
      setHeights(m);
    });
    for (const el of document.querySelectorAll<HTMLElement>('[data-sticky-id]')) ro.observe(el);
    return () => ro.disconnect();
  }, [ids]);
  return heights;
}

/**
 * Threads between notes on a board: red and hanging a little, as real ones do, unless set otherwise. A thread clicked
 * is picked: its ends show (dragged: tied elsewhere), and its points; its properties stand in the panel at the top
 * right (line, colour, width, dashes, heads, ✂). A curve or a straight thread dragged bends through a new point there;
 * an elbow has a handle in its middle. Delete cuts the thread picked.
 */
function Threads({ threads, notes, pageW, heights, onCut, onStyle, onRetie }: {
  threads: NoteThread[]; notes: PageNote[]; pageW: number; heights: ReadonlyMap<string, number>;
  onCut: (id: string) => void; onStyle: (id: string, p: Partial<ThreadStyle>, save?: boolean) => void;
  onRetie: (id: string, which: 'from' | 'to', noteId: string, at: ThreadEnd) => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  // One end of the picked thread being dragged: where the pointer is, and the note (and side) it would be tied to.
  const [moving, setMoving] = useState<{ which: 'from' | 'to'; x: number; y: number; over: string | null; side: ThreadEnd | null } | null>(null);
  const [bending, setBending] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const bent = useRef<Partial<ThreadStyle> | null>(null);
  const byId = new Map(notes.map(n => [n.id, n]));
  const height = Math.max(0, ...notes.map(n => n.y)) + 600;
  // Where a thread is tied on its two notes.
  const endsOf = (t: NoteThread) => {
    const a = byId.get(t.fromId), b = byId.get(t.toId);
    return a && b ? { p: endOf(a, t.style.from, b, pageW, heights), q: endOf(b, t.style.to, a, pageW, heights) } : null;
  };
  // One of a thread's points being dragged (or pulled out of the middle of a stretch: `insert`, once it moves).
  const [shaping, setShaping] = useState<string | null>(null);
  const shape = useRef<{ id: string; index: number; pts: [number, number][]; insert: boolean; x: number; y: number } | null>(null);
  useEffect(() => {
    if (!shaping) return;
    const move = (e: PointerEvent) => {
      const sh = shape.current, t = threads.find(x => x.id === sh?.id), ends = t && endsOf(t);
      if (!sh || !ends || !svg.current) return;
      if (sh.insert && Math.hypot(e.clientX - sh.x, e.clientY - sh.y) < 3) return;
      const r = svg.current.getBoundingClientRect();
      const at = keptPoint(ends.p, ends.q, { x: e.clientX - r.left, y: e.clientY - r.top });
      sh.pts = sh.insert ? [...sh.pts.slice(0, sh.index), at, ...sh.pts.slice(sh.index)] : sh.pts.map((x, i) => (i === sh.index ? at : x));
      sh.insert = false;
      onStyle(sh.id, { points: sh.pts, bend: null }, false);
    };
    const up = () => {
      const sh = shape.current; shape.current = null;
      setShaping(null);
      if (sh && !sh.insert) onStyle(sh.id, { points: sh.pts, bend: null });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
  });
  const startShape = (e: React.PointerEvent, t: NoteThread, index: number, insert: boolean) => {
    if (e.button !== 0) return;
    e.stopPropagation(); e.preventDefault();
    shape.current = { id: t.id, index, pts: keptPoints(t.style), insert, x: e.clientX, y: e.clientY };
    setShaping(t.id);
  };

  // The picked thread: its properties stand in a panel at the top right of the window while it is picked.
  const pickedThread = picked ? threads.find(t => t.id === picked) : undefined;

  // A press anywhere but the thread or its panel, or Esc, lets go of it.
  useEffect(() => {
    if (!picked) return;
    const out = (e: PointerEvent) => { if (!(e.target as Element).closest?.('[data-thread-ui]')) setPicked(null); };
    // Esc lets go of it; Delete (or Backspace) cuts it, unless it is typed somewhere.
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPicked(null);
      else if ((e.key === 'Delete' || e.key === 'Backspace') && !isTyping(e)) { e.preventDefault(); setPicked(null); onCut(picked); }
    };
    window.addEventListener('pointerdown', out);
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('pointerdown', out); window.removeEventListener('keydown', key); };
  }, [picked, onCut]);

  return (
    <>
    {/* Under the notes; over them while a thread is picked, so no note hides its handles. */}
    <svg ref={svg} className={`pointer-events-none absolute left-0 top-0 overflow-visible ${picked ? 'z-[97]' : 'z-[89]'}`} width={pageW} height={height} role="group" aria-label="Sợi chỉ nối các note">
      {threads.map(t => {
        const a = byId.get(t.fromId), b = byId.get(t.toId);
        if (!a || !b) return null;
        const st = t.style;
        let p: End = endOf(a, st.from, b, pageW, heights), q: End = endOf(b, st.to, a, pageW, heights);
        // An end being dragged: on a note it snaps (to the side near the pointer, or the side facing the other end).
        if (picked === t.id && moving) {
          const fixed = moving.which === 'from' ? b : a;
          const target = moving.over ? byId.get(moving.over) : undefined;
          const at = target && target.id !== fixed.id ? endOf(target, moving.side ?? 'auto', fixed, pageW, heights) : { x: moving.x, y: moving.y, side: 'v' as const };
          if (moving.which === 'from') p = at; else q = at;
        }
        // Through its points, if it has any; else hanging by itself (or, an elbow, bent by its handle).
        const ways = wayPoints(st, p, q);
        const through = ways.length ? throughPath(st.kind, [p, ...ways, q]) : null;
        const plain = threadPath(st.kind, p, q, st.kind === 'elbow' ? st.bend : null);
        const d = through?.d ?? plain.d;
        const middle = through ? (ways[Math.floor((ways.length - 1) / 2)]) : { x: plain.mx, y: plain.my };
        const { x: mx, y: my } = middle;
        const hex = threadHex(st), px = threadPx(st), dash = threadDash(st);
        const on = picked === t.id;
        const mark = (h: ThreadHead) => `thread-${t.id}-${h}`;
        // An elbow's handle, dragged: its middle stretch follows the pointer.
        const grab = (e: React.PointerEvent<SVGCircleElement>) => {
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          setBending(true);
        };
        const drag = (e: React.PointerEvent<SVGCircleElement>) => {
          if (!bending || !svg.current) return;
          const r = svg.current.getBoundingClientRect();
          const next = { bend: bendFor(st.kind, p, q, { x: e.clientX - r.left, y: e.clientY - r.top }) };
          bent.current = next;
          onStyle(t.id, next, false);
        };
        const drop = () => {
          if (!bending) return;
          setBending(false);
          if (bent.current) onStyle(t.id, bent.current);
          bent.current = null;
        };
        return (
          <g key={t.id}>
            <defs>
              <HeadMarker id={mark(st.start)} head={st.start} hex={hex} />
              {st.end !== st.start && <HeadMarker id={mark(st.end)} head={st.end} hex={hex} />}
            </defs>
            <path d={d} fill="none" stroke="rgb(0 0 0 / .16)" strokeWidth={px + 0.6} transform="translate(1.5 3)" strokeLinecap="round" strokeDasharray={dash} aria-hidden />
            <path d={d} fill="none" stroke={hex} strokeWidth={on ? px + 1 : px} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dash}
              markerStart={st.start !== 'none' ? `url(#${mark(st.start)})` : undefined} markerEnd={st.end !== 'none' ? `url(#${mark(st.end)})` : undefined} aria-hidden />
            {on && <path d={d} fill="none" stroke={hex} strokeWidth={px + 9} opacity={0.14} strokeLinecap="round" aria-hidden />}
            {/* Clicked: picked, with its handles. Dragged (a curve or straight thread): it bends there, a point added where
                it was taken and following the pointer. Right-clicked: its panel. Double-clicked: a point added there. */}
            <path d={d} fill="none" stroke="transparent" strokeWidth={16} className={st.kind === 'elbow' ? 'cursor-pointer' : 'cursor-grab'} aria-hidden data-thread-ui data-thread-id={t.id}
              style={{ pointerEvents: 'stroke', touchAction: 'none' }}
              onPointerDown={e => {
                if (e.button !== 0 || st.kind === 'elbow' || ways.length >= THREAD_POINTS_MAX || !svg.current) return;
                setPicked(t.id);
                const r = svg.current.getBoundingClientRect();
                const at = keptPoint(p, q, { x: e.clientX - r.left, y: e.clientY - r.top });
                startShape(e, t, keptPoints(st).filter(x => x[0] < at[0]).length, true);
              }}
              onClick={() => setPicked(t.id)}
              onContextMenu={e => { e.preventDefault(); setPicked(t.id); }}
              onDoubleClick={e => {
                if (st.kind === 'elbow' || ways.length >= THREAD_POINTS_MAX || !svg.current) return;
                const r = svg.current.getBoundingClientRect();
                const at = keptPoint(p, q, { x: e.clientX - r.left, y: e.clientY - r.top });
                const pts = keptPoints(st);
                // In its place along the thread: after the points nearer its first end.
                const i = pts.filter(x => x[0] < at[0]).length;
                onStyle(t.id, { points: [...pts.slice(0, i), at, ...pts.slice(i)], bend: null });
              }} />
            {on && (
              <>
                {/* Its two ends: dragged, to another side of the note, or onto another note. */}
                {(['from', 'to'] as const).map(which => {
                  const at = which === 'from' ? p : q;
                  const other = which === 'from' ? t.toId : t.fromId;
                  const where = (e: React.PointerEvent) => {
                    const r = svg.current!.getBoundingClientRect();
                    const over = noteAt(e);
                    return { which, x: e.clientX - r.left, y: e.clientY - r.top, over: over === other ? null : over, side: over && over !== other ? sideNear(e, over) : null };
                  };
                  return (
                    <circle key={which} cx={at.x} cy={at.y} r={moving?.which === which ? 9 : 7.5} fill={moving?.which === which && moving.over ? hex : '#fff'} stroke={hex} strokeWidth={3}
                      filter="drop-shadow(0 1px 2px rgb(0 0 0 / .35))"
                      data-thread-ui className="cursor-move" style={{ pointerEvents: 'all', touchAction: 'none' }} role="button" aria-label={which === 'from' ? 'Kéo đầu sợi chỉ' : 'Kéo cuối sợi chỉ'}
                      onPointerDown={e => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); setMoving(where(e)); }}
                      onPointerMove={e => { if (moving?.which === which) setMoving(where(e)); }}
                      onPointerUp={e => {
                        if (moving?.which !== which) return;
                        const m = where(e);
                        setMoving(null);
                        if (!m.over) return;
                        const current = which === 'from' ? t.fromId : t.toId;
                        // The same note: only the side it is tied at changes. Another: the thread is tied there.
                        if (m.over === current) onStyle(t.id, { [which]: m.side ?? 'auto' });
                        else onRetie(t.id, which, m.over, m.side ?? 'auto');
                      }}
                      onPointerCancel={() => setMoving(null)}>
                      <title>Kéo sang cạnh khác hoặc sang note khác</title>
                    </circle>
                  );
                })}
                {/* An elbow: the handle in its middle, dragged, moves its middle stretch; double-clicked, puts it back. */}
                {st.kind === 'elbow' && (
                  <circle cx={mx} cy={my} r={7} fill="#fff" stroke={hex} strokeWidth={2.5} data-thread-ui className={bending ? 'cursor-grabbing' : 'cursor-grab'}
                    style={{ pointerEvents: 'all', touchAction: 'none' }} role="slider" aria-label="Kéo để dời đoạn giữa" aria-valuenow={st.bend ?? 0}
                    onPointerDown={grab} onPointerMove={drag} onPointerUp={drop} onPointerCancel={drop}
                    onDoubleClick={() => onStyle(t.id, { bend: null })}>
                    <title>Kéo để dời · bấm đúp để đặt lại</title>
                  </circle>
                )}
                {/* A curve or a straight thread: its points, dragged to move them, double-clicked to take them away;
                    and a small one in the middle of each stretch, pulled to add a point there. */}
                {ways.map((w, i) => (
                  <circle key={`way${i}`} cx={w.x} cy={w.y} r={5.5} fill={hex} stroke="#fff" strokeWidth={2} data-thread-ui className={shaping ? 'cursor-grabbing' : 'cursor-grab'}
                    style={{ pointerEvents: 'all', touchAction: 'none' }} role="button" aria-label={`Điểm uốn ${i + 1}: kéo để dời, bấm đúp để bỏ`}
                    onPointerDown={e => startShape(e, t, i, false)}
                    onDoubleClick={() => onStyle(t.id, { points: keptPoints(st).filter((_, k) => k !== i), bend: null })}>
                    <title>Kéo để dời · bấm đúp để bỏ điểm này</title>
                  </circle>
                ))}
              </>
            )}
          </g>
        );
      })}
    </svg>
    {/* Its properties: at the top right of the window, under the board's buttons, out of the way of the thread. */}
    {pickedThread && (
      <Inspector data-thread-ui title="Sợi chỉ" icon={<Spline size={14} className="opacity-60" />} onClose={() => setPicked(null)}
        target={() => document.querySelector(`[data-thread-id="${CSS.escape(pickedThread.id)}"]`)?.getBoundingClientRect() ?? null}>
        <ThreadPanel style={pickedThread.style} onStyle={x => onStyle(pickedThread.id, x)} onCut={() => { setPicked(null); onCut(pickedThread.id); }} />
      </Inspector>
    )}
    </>
  );
}

/** A thread's head as a small picture: a stroke ending in it, facing right (or left, for the first end). */
function HeadIcon({ head, flip = false }: { head: ThreadHead; flip?: boolean }) {
  return (
    <svg viewBox="0 0 26 12" className="h-3 w-[26px]" aria-hidden style={flip ? { transform: 'scaleX(-1)' } : undefined}>
      <path d={`M 2 6 H ${head === 'none' ? 24 : 19}`} stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" />
      {head === 'triangle' && <path d="M 17 2 L 24 6 L 17 10 z" fill="currentColor" />}
      {head === 'open' && <path d="M 18 2.5 L 24 6 L 18 9.5" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />}
      {head === 'dot' && <circle cx="21" cy="6" r="3" fill="currentColor" />}
      {head === 'diamond' && <path d="M 16 6 L 20 2.8 L 24 6 L 20 9.2 z" fill="currentColor" />}
      {head === 'bar' && <path d="M 21 2 V 10" stroke="currentColor" strokeWidth={2} strokeLinecap="round" />}
    </svg>
  );
}

/** A thread's panel: what it looks like (line, colour, width, dashes, heads). Where it is tied: its ends are dragged. */
function ThreadPanel({ style, onStyle, onCut }: { style: ThreadStyle; onStyle: (p: Partial<ThreadStyle>) => void; onCut: () => void }) {
  const chip = (on: boolean) => `flex h-7 items-center justify-center gap-1 rounded-lg px-1.5 text-[12px] transition ${on ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900' : 'hover:bg-black/5 dark:hover:bg-white/10'}`;
  const label = 'mb-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-zinc-500';
  const icon = (k: ThreadStyle['kind']) => (
    <svg viewBox="0 0 24 12" className="h-3 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden>
      {k === 'curve' ? <path d="M2 3 Q12 15 22 3" /> : k === 'straight' ? <path d="M2 10 L22 2" /> : <path d="M2 2 V7 H22 V11" />}
    </svg>
  );
  const heads = (which: 'start' | 'end') => (
    <div className="grid grid-cols-6 gap-0.5">
      {THREAD_HEADS.map(h => (
        <button key={h.key} type="button" onClick={() => onStyle({ [which]: h.key })} aria-pressed={style[which] === h.key} title={h.name} aria-label={h.name} className={chip(style[which] === h.key)}>
          <HeadIcon head={h.key} flip={which === 'start'} />
        </button>
      ))}
    </div>
  );
  return (
    <div data-thread-ui className="space-y-2.5 p-0.5">
      <div>
        <p className={label}>
          Đường nối
          {(style.bend !== null || style.points.length > 0) && <button type="button" onClick={() => onStyle({ bend: null, points: [] })} className="font-normal normal-case tracking-normal text-zinc-500 underline-offset-2 hover:text-zinc-900 hover:underline dark:hover:text-zinc-100">↺ Bỏ uốn</button>}
        </p>
        <div className="grid grid-cols-3 gap-1">
          {THREAD_KINDS.map(k => <button key={k.key} type="button" onClick={() => onStyle({ kind: k.key })} aria-pressed={style.kind === k.key} className={`${chip(style.kind === k.key)} whitespace-nowrap !px-1 text-[11.5px]`}>{icon(k.key)}{k.name}</button>)}
        </div>
        <p className="mt-1 text-[11px] leading-snug text-zinc-500">Kéo thẳng sợi chỉ để uốn, mỗi lần kéo thêm một điểm. Bấm đúp một điểm để bỏ. Kéo hai đầu để đổi chỗ nối. Delete để cắt.</p>
      </div>
      <div className="flex items-center gap-1.5">
        {THREAD_COLORS.map(c => (
          <button key={c.key} type="button" onClick={() => onStyle({ color: c.key })} title={c.name} aria-label={c.name} aria-pressed={style.color === c.key}
            className={`h-6 w-6 shrink-0 rounded-full transition hover:scale-110 ${style.color === c.key ? 'ring-2 ring-offset-2 ring-zinc-900/60 dark:ring-white/70 dark:ring-offset-zinc-900' : ''}`} style={{ background: c.hex }} />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <p className={label}>Nét</p>
          <div className="grid grid-cols-3 gap-0.5">
            {THREAD_LINES.map(l => (
              <button key={l.key} type="button" onClick={() => onStyle({ line: l.key })} aria-pressed={style.line === l.key} title={l.name} aria-label={`Nét ${l.name.toLowerCase()}`} className={chip(style.line === l.key)}>
                <svg viewBox="0 0 20 4" className="h-1 w-5" aria-hidden><path d="M2 2 H18" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeDasharray={l.key === 'dash' ? '5 3.5' : l.key === 'dot' ? '0.1 4' : undefined} /></svg>
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className={label}>Độ dày</p>
          <div className="grid grid-cols-3 gap-0.5">
            {THREAD_WIDTHS.map(w => (
              <button key={w.key} type="button" onClick={() => onStyle({ width: w.key })} aria-pressed={style.width === w.key} title={w.name} aria-label={`Sợi ${w.name.toLowerCase()}`} className={chip(style.width === w.key)}>
                <span className="w-4 rounded-full bg-current" style={{ height: w.px }} aria-hidden />
              </button>
            ))}
          </div>
        </div>
      </div>
      <div>
        <p className={label}>
          Đầu sợi chỉ
          <button type="button" onClick={() => onStyle({ start: style.end, end: style.start })} title="Đổi chiều" className="font-normal normal-case tracking-normal text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">⇄ Đổi chiều</button>
        </p>
        {heads('start')}
        <p className="mb-1 mt-2 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">Cuối sợi chỉ</p>
        {heads('end')}
      </div>
      <button type="button" onClick={onCut}
        className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg text-[13px] text-rose-600 ring-1 ring-rose-200 transition hover:bg-rose-50 dark:ring-rose-500/30 dark:hover:bg-rose-500/10">
        <Scissors size={14} />Cắt sợi chỉ
      </button>
    </div>
  );
}

function Note({ note, pageW, surface, autoFocus, enter, onChange, onSave, onDelete, thread, pageMove, picked = false, group, inspect }: {
  note: PageNote; pageW: number; surface: HTMLElement | null; autoFocus: boolean;
  /** On a board: picked by a click, its settings stand in the panel at the top right (`on`); a right click or ⋯ picks it too. */
  inspect?: { on: boolean; open: () => void; close: () => void };
  /** How long it waits before dropping onto the page, in ms, when the page's notes come in together. */
  enter?: number;
  /** Picked with others (a box dragged over the board); dragged, they all move together. */
  picked?: boolean; group?: { move: (left: number, y: number) => void; done: () => void };
  onChange: (p: Partial<PageNote>) => void; onSave: (p: Partial<PageNote>) => Promise<boolean>; onDelete: () => void;
  /** On a board: the note a thread is being drawn from, starting one from this note, and ending one on it. */
  thread?: {
    drawing: string | null; start: () => void; end: () => void;
    /** One of its knobs pressed: a thread pulled from that side of it. */
    pull: (at: KnobSide, e: RPointerEvent<HTMLElement>) => void;
    /** A thread being pulled is over this note (let go, it is tied here); and whether one is being pulled at all. */
    hot: boolean; pulling: boolean;
  };
  /** On a board: the page it is on, and moving it to another page of the board. */
  pageMove?: { here: string; to: (page: BoardPage) => void };
}) {
  // While a thread is being drawn from another note, a click on this one ties it here.
  const target = !!thread?.drawing && thread.drawing !== note.id;
  const paper = PAPER[note.color];
  const WIDTH = note.width;
  const size = textSizeOf(note.textSize);
  const left = Math.min(pageW - WIDTH - 8, Math.max(8, leftAt(note.x, pageW)));
  // Its menu (a right click on it, or ⋯): colour, size, deadline, the look of the sheet, and what can be done to it.
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const sizing = !!menu || !!inspect?.on;
  const menuButton = useMenuButton(sizing, setMenu);
  const [pages, setPages] = useState<BoardPage[] | null>(null);
  const [moving, setMoving] = useState(false);
  const openMove = () => {
    setMoving(o => !o);
    if (pageMove && !pages) getPagesAction(pageMove.here).then(setPages).catch(() => setPages([]));
  };
  const resize = useRef<{ x: number; y: number; w: number; h: number } | null>(null);
  const [resizing, setResizing] = useState(false);
  const [saved, setSaved] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [confirm, setConfirm] = useState(false);
  const [lifted, setLifted] = useState(false);
  const [gone, setGone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const area = useRef<HTMLDivElement>(null);
  const look = note.look;
  const tilt = lookTilt(look, note.id);
  const setLook = (p: Partial<NoteLook>) => { const next = { ...look, ...p }; onChange({ look: next }); void onSave({ look: next }); };
  const [prompt] = useState(() => NOTE_PROMPTS[Math.abs(Math.round(tilt * 10)) % NOTE_PROMPTS.length]);

  // The text saves itself a moment after the last key.
  const write = (content: string) => {
    onChange({ content });
    setSaved('saving');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const ok = await onSave({ content });
      setSaved(ok ? 'saved' : 'idle');
      if (ok) timer.current = setTimeout(() => setSaved('idle'), 1600);
    }, 700);
  };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  // A new note is ready to write in. It is stuck in view already: focusing must not scroll the page.
  useEffect(() => { if (autoFocus) area.current?.focus({ preventScroll: true }); }, [autoFocus]);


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
    if (group) group.move(x, Math.max(0, at.y - drag.current.dy));
    else onChange({ x: xAt(x, pageW), y: Math.max(0, at.y - drag.current.dy) });
  };
  // The corner: drag it to make the note wider or narrower.
  const resizeDown = (e: RPointerEvent<HTMLSpanElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    resize.current = { x: e.clientX, y: e.clientY, w: WIDTH, h: area.current?.offsetHeight ?? 104 };
    setResizing(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const resizeMove = (e: RPointerEvent<HTMLSpanElement>) => {
    if (!resize.current) return;
    const w = Math.round(Math.min(NOTE_WIDTH.max, Math.max(NOTE_WIDTH.min, resize.current.w + e.clientX - resize.current.x, 0)) / 4) * 4;
    const h = Math.round(Math.min(NOTE_HEIGHT.max, Math.max(NOTE_HEIGHT.min, resize.current.h + e.clientY - resize.current.y)) / 4) * 4;
    // A height is kept only once the corner went down or up: a sideways drag leaves the note growing with its text.
    const tall = note.height !== null || Math.abs(e.clientY - resize.current.y) > 6;
    onChange({ width: Math.min(w, pageW - left - 8), ...(tall && { height: h }) });
  };
  const resizeUp = () => {
    if (!resize.current) return;
    resize.current = null;
    setResizing(false);
    void onSave({ width: note.width, height: note.height });
  };
  const up = () => {
    if (!drag.current) return;
    drag.current = null;
    setLifted(false);
    if (group) group.done(); else void onSave({ x: note.x, y: note.y });
  };

  if (note.collapsed) {
    return (
      <button type="button" onClick={() => { if (target) { thread!.end(); return; } onChange({ collapsed: false }); void onSave({ collapsed: false }); }}
        title={note.content.trim().slice(0, 80) || 'Note trống'} aria-label="Mở note" data-sticky-id={note.id} data-picked={picked || undefined}
        className={`note-wiggle absolute z-[90] flex h-11 w-11 items-center justify-center rounded-2xl text-[22px] shadow-[0_8px_18px_-8px_rgb(0_0_0/0.4)] transition hover:scale-110 ${thread?.hot ? 'scale-125 ring-4 ring-rose-500' : picked ? 'ring-4 ring-sky-500/80' : 'ring-2 ring-white/70'}`}
        style={{ left: left + WIDTH - 44, top: note.y, background: paper.strip, rotate: `${tilt * 3}deg` }}>
        <span aria-hidden>{paper.emoji}</span>
      </button>
    );
  }

  // What can be set on it: in its menu, or, on a board, in the panel at the top right while it is picked.
  const settings = (
    <>
          <div className="flex items-center justify-between gap-1 px-0.5" role="radiogroup" aria-label="Màu giấy">
            {NOTE_COLORS.map(c => (
              <button key={c} type="button" role="radio" aria-checked={c === note.color} title={PAPER[c].name} aria-label={PAPER[c].name}
                onClick={() => { onChange({ color: c }); void onSave({ color: c }); }}
                className={`flex h-8 w-8 items-center justify-center rounded-full text-[15px] transition hover:scale-110 ${c === note.color ? 'ring-2 ring-zinc-900/60 ring-offset-2 dark:ring-white/70 dark:ring-offset-zinc-900' : 'ring-1 ring-black/10'}`}
                style={{ background: PAPER[c].bg }}><span aria-hidden>{PAPER[c].emoji}</span></button>
            ))}
          </div>
          <div className="border-t border-black/5 pt-1.5 dark:border-white/10">
            {thread && <MenuItem icon={<Spline size={14} />} on={thread.drawing === note.id} onClick={() => { closeMenu(); thread.start(); }}>Nối sợi chỉ tới note khác</MenuItem>}
            {pageMove && <MenuItem icon={<FileInput size={14} />} onClick={() => { closeMenu(); openMove(); }}>Chuyển sang trang khác…</MenuItem>}
            <MenuItem icon={<Minus size={14} />} onClick={() => { closeMenu(); onChange({ collapsed: true }); void onSave({ collapsed: true }); }}>Thu gọn</MenuItem>
            <MenuItem icon={<Trash2 size={14} />} danger onClick={() => { if (!confirm) { setConfirm(true); setTimeout(() => setConfirm(false), 2500); return; } closeMenu(); setGone(true); onDelete(); }}>
              {confirm ? 'Bấm lần nữa để vò bỏ' : 'Xoá note'}
            </MenuItem>
          </div>
          <div className="border-t border-black/5 pt-2.5 dark:border-white/10">
            <p className="mb-1 text-[11px] font-medium text-zinc-500">Cỡ chữ</p>
            <div className="grid grid-cols-4 gap-1" role="radiogroup" aria-label="Cỡ chữ">
              {TEXT_SIZES.map((t, i) => (
                <button key={t.key} type="button" role="radio" aria-checked={note.textSize === t.key} aria-label={`Chữ ${t.name}`} title={t.name}
                  onClick={() => { onChange({ textSize: t.key }); void onSave({ textSize: t.key }); }}
                  className={`flex h-8 items-end justify-center rounded-lg pb-1 font-serif leading-none transition ${note.textSize === t.key ? 'bg-zinc-900 text-white' : 'hover:bg-black/5'}`}
                  style={{ fontSize: 11 + i * 4 }}>A</button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-1 text-[11px] font-medium text-zinc-500">Cỡ note <span className="font-normal">· hoặc kéo góc dưới, cả ngang lẫn dọc</span></p>
            <div className="grid grid-cols-4 gap-1" role="radiogroup" aria-label="Cỡ note">
              {NOTE_WIDTHS.map((w, i) => (
                <button key={w.key} type="button" role="radio" aria-checked={note.width === w.px} aria-label={`Note ${w.name}`} title={`${w.name} · ${w.px}px`}
                  onClick={() => { const v = Math.min(w.px, pageW - left - 8); onChange({ width: v }); void onSave({ width: v }); }}
                  className={`flex h-8 items-center justify-center rounded-lg transition ${note.width === w.px ? 'bg-zinc-900 text-white' : 'hover:bg-black/5'}`}>
                  <span className="rounded-[2px] border-[1.5px] border-current" style={{ width: 8 + i * 4, height: 7 + i * 3 }} />
                </button>
              ))}
            </div>
            {note.height && (
              <button type="button" onClick={() => { onChange({ height: null }); void onSave({ height: null }); }}
                className="mt-2 w-full rounded-lg py-1.5 text-[11.5px] text-zinc-600 ring-1 ring-black/10 transition hover:bg-black/5">↕ Cao tự giãn theo chữ</button>
            )}
          </div>
          <div className="mt-3 border-t border-black/5 pt-3">
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">Hạn chót</p>
            <DueInput compact value={note.due} onChange={due => { onChange({ due }); void onSave({ due }); }} />
          </div>
          <LookSettings look={look} onPick={setLook} />
    </>
  );
  return (
    <div data-sticky-id={note.id} data-picked={picked || undefined} onClickCapture={target ? e => { e.preventDefault(); e.stopPropagation(); thread!.end(); } : undefined}
      onContextMenu={target ? undefined : e => { const at = menuAtClick(e); if (!at) return; e.preventDefault(); if (inspect) inspect.open(); else setMenu(at); }}
      className={`note-paper note-tilt absolute flex flex-col ${lookClass(look)} ${sizing ? 'z-[96]' : 'z-[90]'} ${resizing ? 'note-sizing' : ''} shadow-[0_20px_36px_-20px_rgb(0_0_0/0.5),0_2px_6px_-2px_rgb(0_0_0/0.15)] ${gone ? 'note-crumple' : 'sticky-note-in'} ${lifted ? 'note-lifted' : ''} ${target ? 'cursor-crosshair ring-4 ring-rose-400/60' : ''} ${thread?.drawing === note.id ? 'ring-4 ring-rose-500' : ''} ${thread?.hot ? 'note-lifted ring-4 ring-rose-500' : ''} ${thread?.pulling ? 'note-pull' : ''} ${picked ? 'ring-4 ring-sky-500/80 ring-offset-2 ring-offset-transparent' : ''}`}
      style={{ left, top: note.y, width: WIDTH, color: paper.ink, ...(enter && { animationDelay: `${enter}ms` }), ['--paper' as string]: paper.bg, ['--tape' as string]: paper.tape, ['--tilt' as string]: `${tilt}deg`, ['--tape-tilt' as string]: `${-tilt * 1.5}deg` }}>
      <NoteAttach look={look} />
      {/* The top of the sheet: drag it to move the note. How saving goes sits in its corner. */}
      <div onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        className="flex h-6 cursor-grab touch-none select-none items-start justify-end rounded-t-[3px] px-1.5 pt-1 active:cursor-grabbing">
        {/* In a slot of its own size: nothing beside it moves. */}
        <span className="relative flex h-4 w-4 shrink-0 items-center justify-center" title={saved === 'saving' ? 'Đang lưu…' : saved === 'saved' ? 'Đã lưu' : undefined}>
          <Loader2 size={12} className={`absolute animate-spin transition-opacity ${saved === 'saving' ? 'opacity-50' : 'opacity-0'}`} aria-hidden />
          <Check size={11} className={`absolute transition-opacity duration-700 ${saved === 'saved' ? 'opacity-60' : 'opacity-0'}`} aria-hidden />
          <span className="sr-only" aria-live="polite">{saved === 'saving' ? 'Đang lưu' : saved === 'saved' ? 'Đã lưu' : ''}</span>
        </span>
      </div>
      {/* Its tools float above it while the pointer is on it (or it is written in): out of the way of the text. */}
      <div className="note-float absolute bottom-full left-1/2 z-[3] -translate-x-1/2 pb-3.5" onPointerDown={e => e.stopPropagation()}>
        <div className="flex items-center gap-0.5 whitespace-nowrap rounded-full bg-white/95 p-1 text-zinc-600 shadow-[0_10px_24px_-12px_rgb(0_0_0/0.45)] ring-1 ring-black/10 backdrop-blur dark:bg-zinc-900/95 dark:text-zinc-300 dark:ring-white/10">
          <span className="flex items-center" role="radiogroup" aria-label="Màu giấy">
            {NOTE_COLORS.map(c => (
              <button key={c} type="button" role="radio" aria-label={PAPER[c].name} title={PAPER[c].name} aria-checked={c === note.color}
                onClick={() => { onChange({ color: c }); void onSave({ color: c }); }}
                className={`flex h-6 w-6 items-center justify-center rounded-full text-[13px] leading-none transition hover:scale-125 ${c === note.color ? 'bg-black/[0.07] dark:bg-white/15' : 'opacity-60 grayscale-[.3] hover:opacity-100 hover:grayscale-0'}`}>
                <span aria-hidden>{PAPER[c].emoji}</span>
              </button>
            ))}
          </span>
          <span className="mx-0.5 h-4 w-px shrink-0 bg-black/10 dark:bg-white/15" aria-hidden />
          <EmotionButton className="!h-6 !w-6 [&_svg]:h-3.5 [&_svg]:w-3.5" onPick={e => insertInto(area.current, e)} />
          {thread && (
            <button type="button" aria-label="Nối sợi chỉ tới note khác" title="Nối sợi chỉ" aria-pressed={thread.drawing === note.id} onClick={thread.start}
              className={`flex h-6 w-6 items-center justify-center rounded-full transition hover:bg-black/10 dark:hover:bg-white/10 ${thread.drawing === note.id ? '!bg-rose-500 text-white' : ''}`}><Spline size={13} /></button>
          )}
          {pageMove && (
            <button type="button" aria-label="Chuyển sang trang khác" title="Chuyển sang trang khác" aria-expanded={moving} onClick={openMove}
              className={`flex h-6 w-6 items-center justify-center rounded-full transition hover:bg-black/10 dark:hover:bg-white/10 ${moving ? 'bg-black/10 dark:bg-white/10' : ''}`}><FileInput size={13} /></button>
          )}
          <button type="button" aria-label="Thu gọn note" title="Thu gọn" onClick={() => { onChange({ collapsed: true }); void onSave({ collapsed: true }); }}
            className="flex h-6 w-6 items-center justify-center rounded-full transition hover:bg-black/10 dark:hover:bg-white/10"><Minus size={14} /></button>
          <button type="button" aria-label="Cài đặt note" title="Cài đặt (hoặc chuột phải lên tờ note)" aria-expanded={sizing} aria-haspopup="menu" {...(inspect ? { onClick: inspect.open } : menuButton)}
            className={`flex h-6 w-6 items-center justify-center rounded-full transition hover:bg-black/10 dark:hover:bg-white/10 ${sizing ? 'bg-black/10 dark:bg-white/10' : ''}`}><MoreHorizontal size={15} /></button>
          <button type="button" aria-label={confirm ? 'Bấm lần nữa để xoá' : 'Xoá note'} title={confirm ? 'Bấm lần nữa để xoá' : 'Xoá note'}
            onClick={() => (confirm ? (setGone(true), onDelete()) : (setConfirm(true), setTimeout(() => setConfirm(false), 2500)))}
            className={`flex h-6 items-center justify-center gap-1 rounded-full px-1.5 transition ${confirm ? 'bg-rose-500 text-white' : 'hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15'}`}>
            <Trash2 size={13} />{confirm && <span className="note-hand text-[13px]">Vò bỏ?</span>}
          </button>
        </div>
      </div>
      {moving && pageMove && (
        <div role="menu" aria-label="Chuyển sang trang" className="sticky-note-in absolute right-2 top-8 z-10 w-[200px] rounded-xl bg-white/95 p-1 text-[13px] text-zinc-800 shadow-[0_14px_30px_-14px_rgb(0_0_0/0.45)] ring-1 ring-black/10">
          <p className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">Chuyển sang trang</p>
          {pages === null ? <p className="px-2.5 py-2 text-zinc-500">Đang tải…</p>
            : pages.filter(p => p.path !== pageMove.here).length === 0 ? <p className="px-2.5 py-2 text-[12px] leading-snug text-zinc-500">Bảng mới có một trang. Bấm ＋ trên thanh trang để thêm.</p>
            : pages.map((p, i) => p.path === pageMove.here ? null : (
              <button key={p.id || 'main'} type="button" role="menuitem" onClick={() => { setMoving(false); setGone(true); pageMove.to(p); }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-black/[0.05]">
                <span className="flex h-4 min-w-4 items-center justify-center rounded-[5px] bg-black/[0.07] px-1 text-[10px] font-bold">{i + 1}</span>
                <span className="truncate">{p.name}</span>
              </button>
            ))}
        </div>
      )}
      {menu && <NoteMenu at={menu} onClose={closeMenu} label="Cài đặt note">{settings}</NoteMenu>}
      {inspect?.on && <Inspector title="Note" target={() => document.querySelector(`[data-sticky-id="${CSS.escape(note.id)}"]`)?.getBoundingClientRect() ?? null} icon={<span aria-hidden className="h-3 w-3 rounded-[3px] ring-1 ring-black/20" style={{ background: paper.bg }} />} onClose={inspect.close}>{settings}</Inspector>}
      {/* It grows with its text, unless its height was dragged: then it keeps it, and scrolls. */}
      <RichText elRef={area} value={note.content} onChange={write} maxLength={L.content} placeholder={prompt} label="Nội dung note"
        className={`note-hand w-full overflow-y-auto bg-transparent px-4 pt-1 outline-none ${note.due ? 'pb-10' : 'pb-6'}`}
        style={{ ...(note.height ? { height: note.height } : { minHeight: 104, maxHeight: 360 }), ['--rich-base' as string]: `${size.px}px`, color: paper.ink, fontSize: size.px, lineHeight: `${size.line}px`, ...linesStyle(look.lines, size.line), backgroundAttachment: 'local', backgroundPosition: '0 4px' }} />
      {note.due && <DueBadge due={note.due} className="pointer-events-none absolute bottom-2 left-3" />}
      {/* The knobs a thread is pulled from, one on each side: drag one onto another note (or click it, then the note). */}
      {thread && KNOBS.map(k => (
        <div key={k.side} className={`note-knob-zone absolute z-[4] flex ${k.zone}`}>
          <button type="button" onPointerDown={e => thread.pull(k.side, e)} aria-label={`Kéo từ cạnh ${k.name} tới note khác để nối sợi chỉ`} title="Kéo tới note khác để nối chỉ"
            className="note-knob flex h-3.5 w-3.5 cursor-crosshair touch-none items-center justify-center rounded-full bg-white shadow-[0_2px_6px_-1px_rgb(0_0_0/0.4)] ring-1 ring-black/10 transition hover:scale-150">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-500" aria-hidden />
          </button>
        </div>
      ))}
      <span onPointerDown={resizeDown} onPointerMove={resizeMove} onPointerUp={resizeUp} onPointerCancel={resizeUp}
        onDoubleClick={() => { onChange({ height: null }); void onSave({ height: null }); }}
        role="separator" aria-label="Kéo để đổi cỡ note" title={note.height ? 'Kéo để đổi cỡ · bấm đúp để tờ tự giãn theo chữ' : 'Kéo để đổi cỡ'}
        className="note-grip absolute bottom-0 right-0 z-[3] flex h-8 w-8 cursor-nwse-resize touch-none items-end justify-end p-1.5">
        <svg viewBox="0 0 10 10" className="h-2.5 w-2.5" aria-hidden><path d="M9 2 2 9M9 6 6 9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" fill="none" /></svg>
      </span>
    </div>
  );
}
