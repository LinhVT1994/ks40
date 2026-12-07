'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Clapperboard, Eye, Play } from 'lucide-react';
import type { RailShort } from '../actions';
import { shortPoster } from '../media';
import HoverVideo, { canHover } from './HoverVideo';

/** A row of the newest shorts inside the Explore feed: vertical cards, a tap opens the Shorts feed at that one. */
export default function ShortsRail({ shorts }: { shorts: RailShort[] }) {
  if (!shorts.length) return null;
  return (
    <section aria-label="Shorts" className="border-y border-zinc-100 py-5 dark:border-white/5">
      <div className="mb-3 flex items-center justify-between px-4 sm:px-6">
        <h2 className="flex items-center gap-2 font-display text-base font-semibold text-zinc-900 dark:text-white">
          <Clapperboard className="h-4 w-4 text-primary" /> Shorts
          <span className="hidden text-xs font-normal text-zinc-400 sm:inline">· tóm tắt bài viết trong một phút</span>
        </h2>
        <Link href="/shorts" className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-semibold text-zinc-500 hover:text-primary">
          Xem tất cả <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
      <ul className="no-scrollbar flex snap-x gap-3 overflow-x-auto px-4 pb-1 sm:px-6">
        {shorts.map(s => <RailCard key={s.id} s={s} />)}
      </ul>
    </section>
  );
}

function RailCard({ s }: { s: RailShort }) {
  const [hover, setHover] = useState(false);
  const poster = shortPoster(s);
  return (
    <li className="w-[132px] shrink-0 snap-start sm:w-[148px]">
      <Link href={`/shorts/${s.id}`} className="group block"
        onMouseEnter={() => { if (canHover()) setHover(true); }} onMouseLeave={() => setHover(false)}>
        <div className="relative aspect-[9/16] overflow-hidden rounded-2xl bg-zinc-900 ring-1 ring-black/5 dark:ring-white/10">
          {poster
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={poster} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
            : <Clapperboard className="absolute left-1/2 top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 text-zinc-600" />}
          {s.videoUrl && <HoverVideo src={s.videoUrl} active={hover} />}
          <span className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-gradient-to-t from-black/75 to-transparent p-2 pt-8 text-[11px] font-medium text-white">
            <Eye className="h-3 w-3" /> {s.viewCount.toLocaleString('vi-VN')}
          </span>
          {!hover && (
            <span className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-black/45 text-white ring-1 ring-white/15 backdrop-blur">
              <Play className="ml-px h-3 w-3 fill-current" />
            </span>
          )}
        </div>
        <p className="mt-2 line-clamp-2 text-[13px] font-semibold leading-snug text-zinc-800 group-hover:text-primary dark:text-slate-100">{s.title}</p>
        {s.author.name && <p className="mt-0.5 truncate text-[11px] text-zinc-500">{s.author.name}</p>}
      </Link>
    </li>
  );
}
