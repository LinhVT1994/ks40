'use client';

/*
 * A note's own menu: opened by a right click on the sheet (where the pointer is) or by its ⋯ button (under it). It
 * is laid over the whole window, not inside the sheet, which leans and would lean it too. A click outside it, Esc,
 * or the page scrolling closes it.
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export type MenuAt = { x: number; y: number };

/** Where a right click opens the menu, or nothing when the browser's own menu is wanted (Shift, or text picked to copy). */
export function menuAtClick(e: React.MouseEvent): MenuAt | null {
  if (e.shiftKey) return null;
  const sel = window.getSelection();
  if (sel && !sel.isCollapsed && (e.target as HTMLElement).closest('[contenteditable="true"]')) return null;
  return { x: e.clientX, y: e.clientY };
}

/**
 * The ⋯ button's handlers: it opens the menu under itself, or closes it when it is open (the press outside the menu
 * has closed it already by then: it must not open it again).
 */
export function useMenuButton(open: boolean, setMenu: (at: MenuAt | null) => void) {
  const wasOpen = useRef(false);
  return {
    onPointerDown: () => { wasOpen.current = open; },
    onClick: (e: React.MouseEvent<HTMLElement>) => {
      if (wasOpen.current) { wasOpen.current = false; setMenu(null); return; }
      setMenu(menuAtButton(e.currentTarget));
    },
  };
}

/** Where the ⋯ button opens it: under the button, its right edge lined up with the button's. */
export function menuAtButton(el: HTMLElement): MenuAt {
  const r = el.getBoundingClientRect();
  return { x: r.right - WIDTH, y: r.bottom + 6 };
}

const WIDTH = 240;

export function NoteMenu({ at, onClose, label, children }: { at: MenuAt; onClose: () => void; label: string; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);

  // Kept in the window: moved left or up when it would run off its edge, before it is painted.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.left = `${Math.max(8, Math.min(at.x, window.innerWidth - WIDTH - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(at.y, window.innerHeight - el.offsetHeight - 8))}px`;
  }, [at.x, at.y]);

  useEffect(() => {
    const outside = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    const scroll = (e: Event) => { if (!box.current?.contains(e.target as Node)) onClose(); };
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('keydown', key);
    window.addEventListener('scroll', scroll, true);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('keydown', key);
      window.removeEventListener('scroll', scroll, true);
    };
  }, [onClose]);

  return createPortal(
    <div ref={box} role="menu" aria-label={label} data-no-marquee onContextMenu={e => e.preventDefault()}
      className="notes-popover sticky-note-in fixed z-[130] max-h-[min(80vh,620px)] space-y-2.5 overflow-y-auto rounded-2xl bg-white p-2.5 text-zinc-800 shadow-[0_24px_48px_-20px_rgb(0_0_0/0.5)] ring-1 ring-black/10 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-white/10"
      style={{ left: at.x, top: at.y, width: WIDTH }}>
      {children}
    </div>,
    document.body,
  );
}

/** A row of actions at the top of the menu. */
export function MenuItem({ icon, children, onClick, danger = false, on = false }: { icon: React.ReactNode; children: React.ReactNode; onClick: () => void; danger?: boolean; on?: boolean }) {
  return (
    <button type="button" role="menuitem" onClick={onClick}
      className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[13px] transition ${danger ? 'text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10' : on ? 'bg-black/[0.06] dark:bg-white/10' : 'hover:bg-black/[0.05] dark:hover:bg-white/10'}`}>
      <span className="flex w-4 justify-center opacity-70">{icon}</span>{children}
    </button>
  );
}