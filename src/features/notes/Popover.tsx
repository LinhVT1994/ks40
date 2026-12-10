'use client';

/*
 * A small panel under a button, as the notebook's filters, its streak and the account use: it closes on a click
 * outside, on Escape, and when something in it is picked (children get a close()).
 */
import { useEffect, useRef, useState } from 'react';

export function Popover({ trigger, children, align = 'left', side = 'bottom', label, className = '' }: {
  trigger: (p: { open: boolean; toggle: () => void }) => React.ReactNode;
  children: (close: () => void) => React.ReactNode;
  align?: 'left' | 'right';
  /** Below the button, or above it (at the foot of a column). */
  side?: 'top' | 'bottom';
  /** What the panel is, for screen readers. */
  label: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', close);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', close); };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      {trigger({ open, toggle: () => setOpen(o => !o) })}
      {open && (
        <div role="dialog" aria-label={label}
          className={`sticky-note-in absolute z-[120] rounded-2xl ${side === 'top' ? 'bottom-full mb-2' : 'top-full mt-2'} notes-popover bg-white p-2 text-zinc-800 shadow-[0_24px_48px_-20px_rgb(0_0_0/0.45)] ring-1 ring-black/5 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-white/10 ${align === 'right' ? 'right-0' : 'left-0'} ${className}`}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}
