'use client';

import React, { useState } from 'react';
import { Clapperboard, Play } from 'lucide-react';
import type { ArticleShort } from '../actions';
import { shortPoster } from '../media';
import ShortModal from './ShortModal';

/** On an article: its video summaries. A tap plays one in a window over the page, with sound, without leaving. */
export default function ArticleShorts({ shorts }: { shorts: ArticleShort[] }) {
  const [open, setOpen] = useState<ArticleShort | null>(null);

  if (!shorts.length) return null;
  return (
    <>
      <div className="my-6 flex items-center gap-3 overflow-x-auto rounded-2xl border border-zinc-200 bg-white/70 p-2.5 pr-4 backdrop-blur dark:border-white/10 dark:bg-white/[0.03]">
        {shorts.map(s => {
          const poster = shortPoster(s);
          return (
            <button key={s.id} type="button" onClick={() => setOpen(s)} aria-label={`Xem Short: ${s.title}`}
              className="group relative h-24 w-[54px] shrink-0 overflow-hidden rounded-xl bg-zinc-900 ring-1 ring-black/5 dark:ring-white/10">
              {poster
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={poster} alt="" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
                : <Clapperboard className="absolute left-1/2 top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 text-zinc-500" />}
              <span className="absolute inset-0 grid place-items-center bg-black/25 transition-colors group-hover:bg-black/40">
                <Play className="ml-0.5 h-5 w-5 fill-white text-white drop-shadow" />
              </span>
            </button>
          );
        })}
        <button type="button" onClick={() => setOpen(shorts[0])} className="min-w-0 flex-1 text-left">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-primary">
            <Clapperboard className="h-3.5 w-3.5" /> Tóm tắt bằng video
          </span>
          <span className="mt-0.5 block truncate text-sm font-semibold text-zinc-800 dark:text-slate-100">{shorts[0].title}</span>
          <span className="mt-0.5 block text-xs text-zinc-500">Xem nhanh ý chính trước khi đọc</span>
        </button>
      </div>

      {open && <ShortModal short={open} onClose={() => setOpen(null)} />}
    </>
  );
}
