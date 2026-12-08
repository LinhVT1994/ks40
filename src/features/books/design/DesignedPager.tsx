'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Maximize2, Minimize2, X } from 'lucide-react';
import { foldPage } from '@/features/books/lib/pageFold';
import DesignedPage from './DesignedPage';
import { PAGE_H, PAGE_W, type BookDesign } from './types';

const START_KEY = 'lenote:book-start';
const TURN_MS = 520;

/**
 * "Đọc kiểu sách" for a designed chapter: its pages as the author laid them out, scaled to fit the screen, one at a
 * time or two side by side when the screen is wide, turned like paper. The first and last page lead to the chapters
 * either side.
 */
export default function DesignedPager({ chapterTitle, design, prevHref, nextHref, onFinish, onClose }: {
  chapterTitle: string;
  design: BookDesign;
  prevHref: string | null; nextHref: string | null;
  onFinish: () => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const stage = useRef<HTMLDivElement>(null);
  const spreadBox = useRef<HTMLDivElement>(null);
  const turnLayer = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; cols: 1 | 2 } | null>(null);
  const [spread, setSpread] = useState(0);
  const spreadRef = useRef(0);
  const finishTurn = useRef<(() => void) | null>(null);
  const startAtEnd = useRef<boolean | null>(null);
  const finished = useRef(false);

  const pages = design.pages;
  const cols = size?.cols ?? 1;
  const spreads = Math.ceil(pages.length / cols);

  // The page size: as large as the screen allows, three by four; two pages side by side when they fit well.
  const measure = useCallback(() => {
    const el = stage.current;
    if (!el) return;
    const W = el.clientWidth, H = el.clientHeight;
    const two = W >= 900 && (W / 2) / H >= 0.62;
    const c: 1 | 2 = two ? 2 : 1;
    const w = Math.floor(Math.min((W - (c === 2 ? 0 : 0)) / c, (H * PAGE_W) / PAGE_H));
    setSize(s => (s && s.w === w && s.cols === c ? s : { w, cols: c }));
  }, []);
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    measure();
    const ro = new ResizeObserver(measure); ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);

  // Keep the reader on the same page when the spread width changes (a resize, turning the phone).
  const firstPageRef = useRef(0);
  useEffect(() => {
    if (!size) return;
    if (startAtEnd.current === null) {
      startAtEnd.current = sessionStorage.getItem(START_KEY) === 'end';
      sessionStorage.removeItem(START_KEY);
    }
    const s = startAtEnd.current ? spreads - 1 : Math.min(spreads - 1, Math.floor(firstPageRef.current / cols));
    finishTurn.current?.();
    spreadRef.current = s;
    const id = requestAnimationFrame(() => setSpread(s));
    return () => cancelAnimationFrame(id);
  }, [size, cols, spreads]);
  useEffect(() => {
    firstPageRef.current = spread * cols;
    if (size && spread >= spreads - 1 && !finished.current) { finished.current = true; onFinish(); }
  }, [spread, cols, spreads, size, onFinish]);

  useEffect(() => {
    if (nextHref) router.prefetch(nextHref);
    if (prevHref) router.prefetch(prevHref);
  }, [router, nextHref, prevHref]);

  const jump = useCallback((to: number) => { finishTurn.current?.(); startAtEnd.current = false; spreadRef.current = to; setSpread(to); }, []);

  const turnTo = useCallback((to: number) => {
    finishTurn.current?.();
    const layer = turnLayer.current, box = spreadBox.current, from = spreadRef.current;
    if (!layer || !box || Math.abs(to - from) !== 1 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { jump(to); return; }
    startAtEnd.current = false;
    spreadRef.current = to;
    const fwd = to > from;
    // Forward: the spread being left turns over the new one; back: the previous spread comes in over the current one.
    const copyOf = (n: number) => {
      const node = box.cloneNode(true) as HTMLElement;
      node.setAttribute('aria-hidden', 'true');
      node.dataset.copyOf = String(n);
      Object.assign(node.style, { position: 'absolute', inset: '0' });
      return node;
    };
    let front: HTMLElement;
    if (fwd) { front = copyOf(from); flushSync(() => setSpread(to)); }
    else { flushSync(() => setSpread(to)); front = copyOf(to); flushSync(() => setSpread(from)); }
    const end = foldPage({
      layer, front, paper: '#ffffff', forward: fwd, duration: TURN_MS,
      onEnd: () => {
        if (finishTurn.current === end) finishTurn.current = null;
        if (!fwd) flushSync(() => setSpread(to));
      },
    });
    finishTurn.current = end;
  }, [jump]);

  const next = useCallback(() => {
    const s = spreadRef.current;
    if (s < spreads - 1) turnTo(s + 1);
    else if (nextHref) { finishTurn.current?.(); router.push(nextHref); }
  }, [spreads, nextHref, router, turnTo]);
  const prev = useCallback(() => {
    const s = spreadRef.current;
    if (s > 0) turnTo(s - 1);
    else if (prevHref) { finishTurn.current?.(); sessionStorage.setItem(START_KEY, 'end'); router.push(prevHref); }
  }, [prevHref, router, turnTo]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { onClose(); return; }
      if (['ArrowRight', 'PageDown'].includes(e.key) || (e.key === ' ' && !e.shiftKey)) { e.preventDefault(); next(); }
      if (['ArrowLeft', 'PageUp'].includes(e.key) || (e.key === ' ' && e.shiftKey)) { e.preventDefault(); prev(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev, onClose]);
  useEffect(() => {
    const old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = old; };
  }, []);

  // Controls float and fade away while reading.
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

  const touch = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; };
  const onTouchEnd = (e: React.TouchEvent) => {
    const t = touch.current; touch.current = null;
    if (!t) return;
    const dx = e.changedTouches[0].clientX - t.x, dy = e.changedTouches[0].clientY - t.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) (dx < 0 ? next : prev)();
  };
  const onTap = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('a, button')) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    if (x > 0.66) next(); else if (x < 0.34) prev();
    else if (controls) { clearTimeout(hideTimer.current); setControls(false); } else showControls();
  };

  const shown = pages.slice(spread * cols, spread * cols + cols);
  const chrome = { color: '#8e8e93' } as const;
  const btn = 'flex h-10 w-10 items-center justify-center rounded-full bg-white/80 shadow-sm ring-1 ring-black/5 backdrop-blur transition hover:bg-white';

  return (
    <main aria-label={`Đọc kiểu sách: ${chapterTitle}`} onMouseMove={e => { if (e.clientY < 120 || controls) showControls(); }}
      className="fixed inset-0 z-[9999] flex flex-col bg-[#e9e9ec]">
      <header className={`absolute inset-x-0 top-0 z-20 flex items-center justify-between p-2 transition-opacity duration-300 sm:p-3 ${controls ? 'opacity-100' : 'pointer-events-none opacity-0'}`}>
        <button type="button" onClick={onClose} title="Thoát (Esc)" aria-label="Thoát chế độ sách" className={btn} style={chrome}>
          <X className="h-[18px] w-[18px]" />
        </button>
        {canFull && (
          <button type="button" onClick={toggleFull} title={full ? 'Thoát toàn màn hình' : 'Toàn màn hình'} aria-label={full ? 'Thoát toàn màn hình' : 'Toàn màn hình'} className={btn} style={chrome}>
            {full ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        )}
      </header>

      <div className="relative min-h-0 flex-1 select-none" onClick={onTap} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <div className="flex h-full flex-col px-3 pt-3 sm:px-6 sm:pt-6">
          <div ref={stage} className="flex min-h-0 flex-1 items-center justify-center">
            {size && (
              <div className="relative" style={{ width: size.w * cols, height: (size.w * PAGE_H) / PAGE_W }}>
                <div ref={spreadBox} className="flex h-full w-full overflow-hidden rounded-[3px] bg-white shadow-[0_18px_50px_-12px_rgba(0,0,0,0.35)]">
                  {shown.map((p, i) => (
                    <DesignedPage key={p.id} page={p} style={{ width: size.w, flex: 'none' }}
                      label={`Trang ${spread * cols + i + 1}`} />
                  ))}
                  {/* The spine's soft shadow on a two-page spread. */}
                  {cols === 2 && <div aria-hidden className="pointer-events-none absolute inset-y-0 left-1/2 w-16 -translate-x-1/2 bg-[linear-gradient(to_right,transparent,rgba(0,0,0,0.10)_48%,rgba(0,0,0,0.16)_50%,rgba(0,0,0,0.10)_52%,transparent)]" />}
                </div>
                <div ref={turnLayer} aria-hidden className="pointer-events-none absolute inset-0 z-10" />
              </div>
            )}
          </div>
          {/* Page numbers under each page. */}
          <div aria-live="polite" className="mx-auto flex h-9 shrink-0 items-center text-[12px] tabular-nums" style={{ ...chrome, width: size ? size.w * cols : undefined }}>
            {Array.from({ length: cols }, (_, i) => spread * cols + i + 1).map(n => (
              <span key={n} className="flex-1 text-center">{n <= pages.length ? n : ''}</span>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
