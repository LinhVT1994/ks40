'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * A panel that slides in from the right, over the page. The page stays usable beside it, so the form can be typed in
 * while the preview follows. Mount it to open; set `closing` to slide it out, and unmount it on `onClosed`.
 */
export default function PreviewDrawer({ title, closing, onClose, onClosed, children }: { title: string; closing: boolean; onClose: () => void; onClosed: () => void; children: ReactNode }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => { close.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    // A dialog over the page takes Escape for itself.
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('[aria-modal="true"]')) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <aside id="preview-drawer" aria-label={title} inert={closing} onTransitionEnd={e => { if (closing && e.target === e.currentTarget) onClosed(); }}
      className={cn('fixed inset-y-3 right-3 z-[150] flex w-[min(460px,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-[1.75rem] bg-white shadow-[0_24px_70px_-20px_rgb(15_23_42/0.4)] ring-1 ring-black/[0.06] transition-transform duration-300 ease-out motion-reduce:duration-[1ms] starting:translate-x-[calc(100%+1.5rem)] dark:bg-zinc-900 dark:ring-white/10',
        closing ? 'translate-x-[calc(100%+1.5rem)]' : 'translate-x-0')}>
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-zinc-100 py-2.5 pl-5 pr-3 dark:border-white/10">
        <p className="text-sm font-semibold text-zinc-800 dark:text-white">{title}</p>
        <button ref={close} type="button" onClick={onClose} aria-label="Đóng xem trước" className="inline-flex h-9 w-9 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 dark:hover:bg-white/10 dark:hover:text-white"><X className="h-4 w-4" /></button>
      </header>
      {children}
    </aside>,
    document.body,
  );
}
