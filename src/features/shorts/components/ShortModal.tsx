'use client';

import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { ArrowUpRight, X } from 'lucide-react';
import type { ShortMedia } from '../media';
import ShortPlayer from './ShortPlayer';

export type ModalShort = ShortMedia & { id: string; title: string };

/** One short playing with sound in a window over the page; Esc, a click outside or "Đóng" closes it. */
export default function ShortModal({ short, onClose }: { short: ModalShort; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; };
  }, [onClose]);

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={short.title}
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={e => { e.stopPropagation(); onClose(); }}>
      <div className="relative flex max-h-full flex-col items-center gap-3" onClick={e => e.stopPropagation()}>
        <div className="relative aspect-[9/16] h-[min(80dvh,760px)] max-w-[calc(100vw-2rem)] overflow-hidden rounded-[24px] bg-black shadow-2xl ring-1 ring-white/10">
          <ShortPlayer short={short} muted={false} />
        </div>
        <div className="flex items-center gap-2">
          <Link href={`/shorts/${short.id}`} className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-900 hover:bg-white/90">
            Xem thêm Shorts <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
          <button type="button" onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white ring-1 ring-white/15 hover:bg-white/20">
            <X className="h-3.5 w-3.5" /> Đóng
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
