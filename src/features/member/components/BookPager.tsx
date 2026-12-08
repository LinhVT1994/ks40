'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { Maximize2, Minimize2, Minus, Plus, X } from 'lucide-react';
const MarkdownViewer = dynamic(() => import('@/components/shared/MarkdownViewer'), { ssr: false });

/*
 * "Đọc kiểu sách": a chapter laid out in pages, quiet like Apple Books. The text flows into CSS columns one page
 * wide (two side by side on a wide screen). The frame stays put; turning a page folds the text box's page over
 * like paper (see turnTo).
 *
 * Arrow keys, Space, a tap on either side or a swipe turn pages; past the last page comes the next chapter, before the
 * first the previous one (opened at its end). Size, typeface and paper are the reader's, kept on this device.
 */

// sizeSet: the reader picked the size with A−/A+; until then it follows the screen.
export type BookPrefs = { size: number; sizeSet?: boolean; font: 'serif' | 'sans'; theme: 'paper' | 'light' | 'dark'; spread: boolean };

const PREFS_KEY = 'lenote:book-prefs';
const START_KEY = 'lenote:book-start';
const DEFAULT_PREFS: BookPrefs = { size: 19, font: 'serif', theme: 'light', spread: true };
const SIZES = { min: 15, max: 26 };
/** The text size that suits a screen: bigger screens are read from farther away. */
function sizeFor(room: number, height: number) {
  const s = room < 520 ? 18 : room < 900 ? 19 : room < 1300 ? 20 : room < 1700 ? 21 : 22;
  return height < 700 ? Math.min(s, 19) : s;
}
const TURN_MS = 460;

type Theme = { label: string; bg: string; ink: string; muted: string; link: string; line: string };
const THEMES: Record<BookPrefs['theme'], Theme> = {
  light: { label: 'Trắng', bg: '#ffffff', ink: '#1d1d1f', muted: '#8e8e93', link: '#0a66d8', line: 'rgba(0,0,0,0.08)' },
  paper: { label: 'Giấy', bg: '#f8f3ea', ink: '#3b342a', muted: '#9b8f7d', link: '#9a5b13', line: 'rgba(59,52,42,0.1)' },
  dark: { label: 'Tối', bg: '#121214', ink: '#e3e1dc', muted: '#7c7c82', link: '#8ab4ff', line: 'rgba(255,255,255,0.08)' },
};
const FONTS: Record<BookPrefs['font'], { label: string; family: string }> = {
  serif: { label: 'Có chân', family: 'ui-serif, "New York", "Noto Serif", Georgia, Cambria, serif' },
  sans: { label: 'Không chân', family: 'var(--font-reading)' },
};

// The reader's choices live in localStorage, read as the page draws (no flash of the default look when moving to
// the next chapter); the server, which cannot see them, draws the default.
let prefsRaw: string | null | undefined;
let prefsCached: BookPrefs = DEFAULT_PREFS;
const prefsListeners = new Set<() => void>();
function readPrefs(): BookPrefs {
  let raw: string | null = null;
  try { raw = localStorage.getItem(PREFS_KEY); } catch { /* private mode */ }
  if (raw !== prefsRaw) {
    prefsRaw = raw;
    try { prefsCached = { ...DEFAULT_PREFS, ...JSON.parse(raw ?? '{}') }; } catch { prefsCached = DEFAULT_PREFS; }
  }
  return prefsCached;
}
function subscribePrefs(cb: () => void) {
  prefsListeners.add(cb);
  window.addEventListener('storage', cb);
  return () => { prefsListeners.delete(cb); window.removeEventListener('storage', cb); };
}
function savePrefs(next: BookPrefs) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { prefsRaw = undefined; prefsCached = next; }
  prefsListeners.forEach(cb => cb());
}

export default function BookPager({ chapterTitle, content, index, prevHref, nextHref, onFinish, onClose }: {
  bookTitle: string; chapterTitle: string; content: string;
  /** 0-based chapter, and how many the book has. */
  index: number; total: number;
  prevHref: string | null; nextHref: string | null;
  /** The last page was reached: the chapter counts as read. */
  onFinish: () => void;
  onClose: () => void;
}) {
  const router = useRouter();
  // The chapters either side, fetched ahead so moving to them is quick.
  useEffect(() => {
    if (nextHref) router.prefetch(nextHref);
    if (prevHref) router.prefetch(prevHref);
  }, [router, nextHref, prevHref]);
  const viewport = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const prefs = useSyncExternalStore(subscribePrefs, readPrefs, () => DEFAULT_PREFS);
  const [settings, setSettings] = useState(false);
  // The spread shown (a pair of pages, or one page), how many spreads and pages the chapter has.
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState(1);
  const [columns, setColumns] = useState(1);
  const [layout, setLayout] = useState({ width: 600, colWidth: 600, gap: 64, cols: 1, size: DEFAULT_PREFS.size });
  // The page the reader is on or turning to, ahead of the state between quick presses.
  const pageRef = useRef(0);
  // The turn running now, if any, and how to end it at once (a quick press, a jump, leaving).
  const finishTurn = useRef<(() => void) | null>(null);
  const turnLayer = useRef<HTMLDivElement>(null);
  // One copy of the laid-out text for the turning page, reused by every turn until the layout changes.
  const copyCache = useRef<{ key: string; node: HTMLElement } | null>(null);
  // Where the reader was, as a share of the chapter, kept across a re-layout (resize, size or font change).
  const at = useRef(0);
  const finished = useRef(false);
  // Came back from the next chapter: open at the end, until the reader turns a page.
  const startAtEnd = useRef<boolean | null>(null);
  // The markdown renders on the client: until it has, the chapter measures one page long.
  const [ready, setReady] = useState(false);
  const lastCount = useRef(-1);
  const measureRef = useRef<() => void>(() => {});
  const theme = THEMES[prefs.theme];
  // The chapter's text, built once: turning a page re-renders the reader, never the markdown.
  const text = useMemo(() => <MarkdownViewer content={content} />, [content]);

  const update = (p: Partial<BookPrefs>) => savePrefs({ ...prefs, ...p });

  // The page under the reader's eyes: one column, or two on a wide screen. A line holds about 60–70 letters, as in
  // a printed book, however wide the window: longer lines tire the eye.
  const measure = useCallback(() => {
    const el = viewport.current, body = strip.current, box = el?.parentElement;
    if (!el || !body || !box) return;
    const cs = getComputedStyle(box);
    const room = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const size = prefs.sizeSet ? prefs.size : sizeFor(room, window.innerHeight);
    const line = size * (prefs.font === 'serif' ? 32 : 30);
    const cols = prefs.spread && room >= 2 * line * 0.85 + 64 ? 2 : 1;
    const gap = cols === 2 ? Math.round(Math.min(104, Math.max(56, room * 0.06))) : room < 560 ? 40 : 96;
    const width = Math.floor(Math.min(room, cols * line + (cols - 1) * gap));
    const colWidth = (width - (cols - 1) * gap) / cols;
    // Lay the text out at the new size now, so it is measured as it will show.
    el.style.width = `${width}px`;
    body.style.columnWidth = `${colWidth}px`;
    body.style.columnGap = `${gap}px`;
    body.style.setProperty('--book-size', `${size}px`);
    setLayout(l => (l.width === width && l.cols === cols && l.gap === gap && l.size === size ? l : { width, colWidth, gap, cols, size }));
    const colCount = Math.max(1, Math.round((body.scrollWidth + gap) / (colWidth + gap)));
    const count = Math.ceil(colCount / cols);
    if (startAtEnd.current === null) {
      startAtEnd.current = sessionStorage.getItem(START_KEY) === 'end';
      sessionStorage.removeItem(START_KEY);
    }
    // The text is laid out once two measures in a row agree (the markdown and its code blocks render in steps).
    const settled = body.children.length > 2 && colCount === lastCount.current;
    if (colCount !== lastCount.current) { lastCount.current = colCount; requestAnimationFrame(() => measureRef.current()); }
    setReady(r => r || settled); // once shown, a later re-layout (size, font, window) does not hide it again
    setColumns(colCount);
    setPages(count);
    const to = startAtEnd.current ? count - 1 : Math.min(count - 1, Math.round(at.current * count));
    finishTurn.current?.();
    pageRef.current = to;
    setPage(to);
  }, [prefs.spread, prefs.size, prefs.sizeSet, prefs.font]);

  useEffect(() => { measureRef.current = measure; }, [measure]);

  // Re-measure as the text arrives (the markdown renders on the client), images load, or the window changes.
  useLayoutEffect(() => {
    const el = viewport.current, body = strip.current;
    if (!el || !body) return;
    let raf = 0;
    const soon = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(measure); };
    const ro = new ResizeObserver(soon); ro.observe(el.parentElement ?? el);
    const mo = new MutationObserver(soon); mo.observe(body, { childList: true, subtree: true });
    body.addEventListener('load', soon, true);
    soon();
    return () => { cancelAnimationFrame(raf); ro.disconnect(); mo.disconnect(); body.removeEventListener('load', soon, true); };
  }, [measure, prefs.size, prefs.sizeSet, prefs.font]);

  useEffect(() => {
    at.current = pages > 1 ? page / pages : 0;
    if (ready && page >= pages - 1 && !finished.current) { finished.current = true; onFinish(); }
  }, [page, pages, onFinish, ready]);

  const jump = useCallback((to: number) => { finishTurn.current?.(); startAtEnd.current = false; pageRef.current = to; setPage(to); }, []);

  /** Spread `n` as it sits in the text box: a copy of the laid-out text, made once per layout. */
  const pageCopy = useCallback((n: number) => {
    const src = strip.current;
    const box = document.createElement('div');
    Object.assign(box.style, { position: 'absolute', inset: '0', overflow: 'hidden', background: theme.bg });
    if (!src) return box;
    const key = `${layout.width}|${layout.gap}|${columns}|${layout.size}|${prefs.font}|${prefs.theme}|${src.childElementCount}`;
    if (copyCache.current?.key !== key) copyCache.current = { key, node: src.cloneNode(true) as HTMLElement };
    const copy = copyCache.current.node;
    copy.style.transform = `translate3d(${-n * (layout.width + layout.gap)}px, 0, 0)`;
    copy.style.transition = 'none';
    copy.setAttribute('aria-hidden', 'true');
    box.appendChild(copy);
    return box;
  }, [layout, theme.bg, columns, prefs.font, prefs.theme]);

  /**
   * Turn one page like paper: the page's lower corner lifts and folds over to the left, its blank back showing,
   * until the page is gone and the next lies under it (back: the same, the other way). Only the text box takes
   * part; the frame around it stays put. Farther moves, and reduced motion, just jump.
   */
  const turnTo = useCallback((to: number) => {
    finishTurn.current?.();
    const layer = turnLayer.current, from = pageRef.current;
    if (!layer || Math.abs(to - from) !== 1 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { jump(to); return; }
    startAtEnd.current = false;
    pageRef.current = to;
    const fwd = to > from;
    const W = layer.clientWidth, H = layer.clientHeight;

    // The turning page: forward it is the page being left (the new one already lies under it); back it is the
    // previous page coming home over the current one.
    const front = pageCopy(fwd ? from : to);
    if (fwd) setPage(to);
    const frontShade = document.createElement('div');
    Object.assign(frontShade.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
    front.appendChild(frontShade);
    // Its back: plain paper, mirrored over the fold, casting a soft shadow on the page below.
    const backWrap = document.createElement('div');
    Object.assign(backWrap.style, { position: 'absolute', inset: '0', pointerEvents: 'none', filter: 'drop-shadow(0 0 10px rgba(0,0,0,0.22))' });
    const back = document.createElement('div');
    Object.assign(back.style, { position: 'absolute', inset: '0', background: theme.bg });
    backWrap.appendChild(back);
    layer.replaceChildren(front, backWrap);

    const pt = (x: number, y: number) => `${x.toFixed(1)}px ${y.toFixed(1)}px`;
    /** Draw the turn `p` of the way through: 0 the page flat, 1 the page gone. */
    const draw = (p: number) => {
      // The fold: a line from the top edge (xt) to the bottom edge (xb), sweeping right to left, leaning most mid-turn
      // so the bottom corner leads.
      const lean = 0.3 * W * Math.sin(Math.PI * p);
      const mid = W * (1 - p) * 1.02;
      const xt = mid + lean / 2, xb = mid - lean / 2;
      front.style.clipPath = `polygon(${pt(-W, -1)}, ${pt(xt, -1)}, ${pt(xb, H + 1)}, ${pt(-W, H + 1)})`;
      // The back is the part beyond the fold, mirrored across it: rotate(2ψ - 180°) · scaleX(-1) about a point on it.
      const psi = Math.atan2(H, xb - xt);
      const beta = (2 * psi * 180) / Math.PI - 180;
      back.style.transformOrigin = pt(xt, 0);
      back.style.transform = `rotate(${beta.toFixed(2)}deg) scaleX(-1)`;
      back.style.clipPath = `polygon(${pt(xt, -1)}, ${pt(W * 3, -1)}, ${pt(W * 3, H + 1)}, ${pt(xb, H + 1)})`;
      // Light: the back is brightest away from the fold; the front curves into shadow near it.
      const deg = (Math.atan2(H, -(xb - xt)) * 180) / Math.PI; // the fold's normal, pointing left
      const fold = (xt + xb) / 2 / W;
      const dim = 0.14 * Math.sin(Math.PI * Math.min(1, p * 1.4));
      back.style.backgroundImage = `linear-gradient(${(deg + 180).toFixed(1)}deg, rgba(0,0,0,${(dim * 0.9).toFixed(3)}) 0%, rgba(255,255,255,0.06) 18%, rgba(0,0,0,${(dim * 0.35).toFixed(3)}) 100%)`;
      frontShade.style.background = `linear-gradient(${deg.toFixed(1)}deg, rgba(0,0,0,0) ${Math.max(0, fold * 100 - 14).toFixed(1)}%, rgba(0,0,0,${dim.toFixed(3)}) ${(fold * 100).toFixed(1)}%, rgba(0,0,0,0) ${(fold * 100 + 0.1).toFixed(1)}%)`;
    };

    const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2) * 0.35 + (1 - Math.pow(1 - t, 3)) * 0.65;
    const start = performance.now();
    let raf = 0;
    const done = () => {
      if (finishTurn.current !== done) return;
      finishTurn.current = null;
      cancelAnimationFrame(raf);
      // Back: put the strip on the new page under the leaf before the leaf goes, so the old page never flashes.
      if (!fwd) flushSync(() => setPage(to));
      layer.replaceChildren();
    };
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / TURN_MS);
      draw(fwd ? ease(t) : 1 - ease(t));
      if (t < 1) raf = requestAnimationFrame(tick); else done();
    };
    draw(fwd ? 0 : 1);
    finishTurn.current = done;
    raf = requestAnimationFrame(tick);
  }, [jump, pageCopy, theme.bg]);

  const next = useCallback(() => {
    const p = pageRef.current;
    if (p < pages - 1) turnTo(p + 1);
    else if (nextHref) { finishTurn.current?.(); router.push(nextHref); }
  }, [pages, nextHref, router, turnTo]);
  const prev = useCallback(() => {
    const p = pageRef.current;
    if (p > 0) turnTo(p - 1);
    else if (prevHref) { finishTurn.current?.(); sessionStorage.setItem(START_KEY, 'end'); router.push(prevHref); }
  }, [prevHref, router, turnTo]);

  // Keys, and no page scroll behind the book.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input, textarea, [contenteditable]')) return;
      if (e.key === 'Escape') { if (settings) setSettings(false); else onClose(); return; }
      if (['ArrowRight', 'PageDown'].includes(e.key) || (e.key === ' ' && !e.shiftKey)) { e.preventDefault(); next(); }
      if (['ArrowLeft', 'PageUp'].includes(e.key) || (e.key === ' ' && e.shiftKey)) { e.preventDefault(); prev(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev, onClose, settings]);
  useEffect(() => {
    const old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = old; };
  }, []);

  // Full screen: the browser's own bars go too, where the browser allows it (not iPhone Safari).
  const [canFull, setCanFull] = useState(false);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setCanFull(!!document.fullscreenEnabled));
    const onChange = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      cancelAnimationFrame(id);
      document.removeEventListener('fullscreenchange', onChange);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, []);
  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen().catch(() => {});
  };

  // The floating controls: shown at first, then out of the way after a few quiet seconds.
  const [controls, setControls] = useState(true);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const showControls = useCallback(() => {
    setControls(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setControls(false), 2500);
  }, []);
  useEffect(() => {
    hideTimer.current = setTimeout(() => setControls(false), 2500);
    return () => clearTimeout(hideTimer.current);
  }, []);
  useEffect(() => { if (settings) { clearTimeout(hideTimer.current); } }, [settings]);

  // A swipe turns the page.
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; };
  const onTouchEnd = (e: React.TouchEvent) => {
    const t = touch.current; touch.current = null;
    if (!t) return;
    const dx = e.changedTouches[0].clientX - t.x, dy = e.changedTouches[0].clientY - t.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) (dx < 0 ? next : prev)();
  };
  // A tap on the outer third of the page turns it, unless it lands on a link, a button or selected text.
  const onTap = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('a, button, input, pre, [role="button"]')) return;
    if (window.getSelection()?.toString()) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    if (x > 0.66) next(); else if (x < 0.34) prev();
    else if (controls && !settings) { clearTimeout(hideTimer.current); setControls(false); } else showControls();
  };

  const firstPage = page * layout.cols + 1;
  const lastPage = Math.min(columns, firstPage + layout.cols - 1);
  const left = columns - lastPage;
  const chrome = { color: theme.muted } as const;

  // A page of its own, over the site's floating tools.
  return (
    <main aria-label={`Đọc kiểu sách: ${chapterTitle}`}
      onMouseMove={e => { if (e.clientY < 120 || controls) showControls(); }}
      className="book-reader fixed inset-0 z-[9999] flex flex-col"
      style={{ background: theme.bg, color: theme.ink }}>
      {/* Controls float over the top margin and fade away while reading; moving the mouse or tapping the middle of
          the page brings them back. */}
      <header className={`absolute inset-x-0 top-0 z-20 flex items-center justify-between px-2 pt-1 transition-opacity duration-300 sm:px-3 ${controls ? 'opacity-100' : 'pointer-events-none opacity-0'}`}>
        <button type="button" onClick={onClose} title="Thoát (Esc)" aria-label="Thoát chế độ sách"
          className="flex h-10 w-10 items-center justify-center rounded-full transition hover:bg-black/[0.05]" style={{ ...chrome, background: theme.bg }}>
          <X className="h-[18px] w-[18px]" />
        </button>
        <div className="relative flex items-center rounded-full" style={{ background: theme.bg }}>
          {canFull && (
            <button type="button" onClick={toggleFull} title={full ? 'Thoát toàn màn hình' : 'Toàn màn hình'} aria-label={full ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
              className="flex h-10 w-10 items-center justify-center rounded-full transition hover:bg-black/[0.05]" style={chrome}>
              {full ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          )}
          <button type="button" onClick={() => setSettings(v => !v)} aria-expanded={settings} title="Cỡ chữ, kiểu chữ, màu nền"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[15px] font-semibold transition hover:bg-black/[0.05]" style={chrome}>
            Aa
          </button>
          {settings && (
            <div className="absolute right-0 top-full z-30 mt-1 w-[17rem] rounded-2xl p-3 text-[13px] shadow-[0_12px_40px_-8px_rgba(0,0,0,0.25)] ring-1 animate-in fade-in zoom-in-95 duration-150"
              style={{ background: theme.bg, color: theme.ink, ['--tw-ring-color' as string]: theme.line }}>
              <div className="flex items-center rounded-xl" style={{ background: theme.line }}>
                <button type="button" aria-label="Chữ nhỏ hơn" disabled={layout.size <= SIZES.min} onClick={() => update({ size: layout.size - 1, sizeSet: true })}
                  className="flex h-10 flex-1 items-center justify-center text-[13px] disabled:opacity-30"><Minus className="mr-1 h-3.5 w-3.5" />A</button>
                <span aria-hidden className="h-5 w-px" style={{ background: theme.line }} />
                <button type="button" aria-label="Chữ to hơn" disabled={layout.size >= SIZES.max} onClick={() => update({ size: layout.size + 1, sizeSet: true })}
                  className="flex h-10 flex-1 items-center justify-center text-[17px] disabled:opacity-30"><Plus className="mr-1 h-4 w-4" />A</button>
              </div>
              <div className="mt-3 flex justify-center gap-3">
                {(Object.keys(THEMES) as BookPrefs['theme'][]).map(t => (
                  <button key={t} type="button" onClick={() => update({ theme: t })} aria-pressed={prefs.theme === t} title={THEMES[t].label} aria-label={THEMES[t].label}
                    className="h-9 w-9 rounded-full transition"
                    style={{ background: THEMES[t].bg, boxShadow: prefs.theme === t ? `0 0 0 2px ${theme.bg}, 0 0 0 4px ${theme.link}` : `inset 0 0 0 1px ${THEMES[t].line}, 0 0 0 1px ${theme.line}` }} />
                ))}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-1.5">
                {(Object.keys(FONTS) as BookPrefs['font'][]).map(f => (
                  <button key={f} type="button" onClick={() => update({ font: f })} aria-pressed={prefs.font === f}
                    className="h-9 rounded-xl text-[14px] transition"
                    style={{ fontFamily: FONTS[f].family, background: prefs.font === f ? theme.line : 'transparent', fontWeight: prefs.font === f ? 600 : 400 }}>
                    {FONTS[f].label}
                  </button>
                ))}
              </div>
              <div className="mt-3 px-1">
                <div className="mb-1 flex justify-between text-[12px]" style={chrome}>
                  <span>Trang {firstPage} / {columns}</span>
                  <span>{left > 0 ? `Còn ${left} trang` : nextHref ? 'Hết chương' : 'Hết sách'}</span>
                </div>
                <input type="range" min={0} max={Math.max(0, pages - 1)} value={page} onChange={e => jump(Number(e.target.value))}
                  aria-label="Đến trang" className="w-full" style={{ accentColor: theme.link }} />
              </div>
              <label className="mt-2 hidden cursor-pointer items-center justify-between rounded-xl px-2 py-2 md:flex">
                <span>Hai trang</span>
                <input type="checkbox" checked={prefs.spread} onChange={e => update({ spread: e.target.checked })} className="h-4 w-4" style={{ accentColor: theme.link }} />
              </label>
            </div>
          )}
        </div>
      </header>

      {/* The page */}
      <div className="relative min-h-0 flex-1 overflow-hidden" onClick={onTap} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <div className="flex h-full flex-col px-5 pt-7 sm:px-10 sm:pt-9 md:px-14 lg:px-16">
          <div ref={viewport} className="relative mx-auto min-h-0 w-full flex-1 overflow-hidden" style={{ width: layout.width }}>
            <div ref={strip} className="book-pages h-full w-full"
              style={{
                columnWidth: `${layout.colWidth}px`, columnGap: `${layout.gap}px`, columnFill: 'auto',
                transform: `translate3d(${-page * (layout.width + layout.gap)}px, 0, 0)`,
                opacity: ready ? 1 : 0, transition: 'opacity 150ms ease-out',
                ['--book-font' as string]: FONTS[prefs.font].family, ['--book-size' as string]: `${layout.size}px`,
                ['--book-ink' as string]: theme.ink, ['--book-muted' as string]: theme.muted,
                ['--book-link' as string]: theme.link, ['--book-line' as string]: theme.line,
              }}>
              <h1 className="book-chapter-title"><span className="book-chapter-no">Chương {index + 1}</span>{chapterTitle}</h1>
              {text}
              <div className="book-end">{nextHref ? 'Hết chương' : 'Hết sách'}</div>
            </div>
            {/* The page being turned, while it turns. */}
            <div ref={turnLayer} aria-hidden className="pointer-events-none absolute inset-0 z-10" />
          </div>
          {/* Page numbers, under each page as in a printed book; they wait for the text to be laid out. */}
          <div aria-live="polite" className="mx-auto flex h-9 shrink-0 items-center text-[12px] tabular-nums transition-opacity duration-150"
            style={{ width: layout.width, gap: layout.gap, color: theme.muted, opacity: ready ? 1 : 0 }}>
            {Array.from({ length: layout.cols }, (_, i) => firstPage + i).map(n => (
              <span key={n} className="flex-1 text-center">{n <= columns ? n : ''}</span>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom: the page number; the slider shows on hover */}
    </main>
  );
}
