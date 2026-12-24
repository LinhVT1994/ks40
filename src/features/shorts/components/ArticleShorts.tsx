'use client';

import React, { useState } from 'react';
import { Clapperboard, Play } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ArticleShort } from '../actions';
import { shortPoster } from '../media';
import HoverVideo, { canHover } from './HoverVideo';
import ShortModal from './ShortModal';

/**
 * On an article: its video summaries, as wide as the text and tinted with the first one's own colours. Resting the
 * pointer on one plays it silently; a tap plays it in a window over the page, with sound, without leaving.
 * `floating` is the version for the column beside the text, which follows the reader down the page.
 */
export default function ArticleShorts({ shorts, floating = false }: { shorts: ArticleShort[]; floating?: boolean }) {
  const [open, setOpen] = useState<ArticleShort | null>(null);

  if (!shorts.length) return null;
  const tint = shortPoster(shorts[0]);
  const modal = open && <ShortModal short={open} onClose={() => setOpen(null)} />;
  if (floating) return <><Floating shorts={shorts} onOpen={setOpen} />{modal}</>;
  return (
    <>
      <section aria-label="Tóm tắt bằng video"
        className="relative isolate mx-auto my-8 w-full max-w-[720px] overflow-hidden rounded-[1.75rem] bg-white shadow-[0_18px_50px_-28px_rgb(15_23_42/0.35)] ring-1 ring-black/[0.06] xl:max-w-[600px] 2xl:max-w-[720px] dark:bg-zinc-900 dark:ring-white/10">
        {tint && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={tint} alt="" aria-hidden className="pointer-events-none absolute inset-0 -z-10 h-full w-full scale-150 object-cover opacity-[0.08] blur-3xl saturate-200 dark:opacity-25" />
        )}
        {shorts.length === 1 ? <Single short={shorts[0]} onOpen={() => setOpen(shorts[0])} /> : (
          <div className="p-5 sm:p-6">
            <Kicker />
            <ul className="no-scrollbar -mx-5 mt-4 flex snap-x scroll-px-5 gap-4 overflow-x-auto px-5 sm:-mx-6 sm:scroll-px-6 sm:px-6">
              {shorts.map(s => <Tile key={s.id} short={s} onOpen={() => setOpen(s)} />)}
            </ul>
          </div>
        )}
      </section>

      {modal}
    </>
  );
}

const Kicker = () => (
  <span className="flex items-center gap-1.5 text-[13px] font-semibold text-primary"><Clapperboard className="h-4 w-4" /> Tóm tắt bằng video</span>
);

/** Whether the pointer rests on an element, for devices that have one. */
function useHover() {
  const [hover, setHover] = useState(false);
  return [hover, { onMouseEnter: () => { if (canHover()) setHover(true); }, onMouseLeave: () => setHover(false) }] as const;
}

/** One video: the still beside its title, the whole card a button. */
function Single({ short, onOpen }: { short: ArticleShort; onOpen: () => void }) {
  const [hover, handlers] = useHover();
  return (
    <button type="button" onClick={onOpen} {...handlers} className="group flex w-full items-center gap-5 p-4 text-left sm:gap-7 sm:p-5">
      <Still short={short} hover={hover} className="w-[112px] sm:w-[136px]" />
      <span className="min-w-0 flex-1">
        <Kicker />
        <span className="mt-2 line-clamp-3 block font-display text-xl font-semibold leading-snug tracking-tight text-zinc-900 sm:text-2xl dark:text-white">{short.title}</span>
        <span className="mt-1.5 block text-sm text-zinc-600 dark:text-slate-300">Nắm ý chính trước khi đọc</span>
        <span className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-full bg-zinc-900 px-4 text-[13px] font-semibold text-white transition-colors group-hover:bg-primary dark:bg-white dark:text-zinc-900 dark:group-hover:bg-primary dark:group-hover:text-white">
          <Play className="h-3.5 w-3.5 fill-current" /> Xem video
        </span>
      </span>
    </button>
  );
}

/** Beside the text: the newest video, the others as small stills under it. Smaller on a low screen, to leave room for the buttons below. */
function Floating({ shorts: [first, ...rest], onOpen }: { shorts: ArticleShort[]; onOpen: (s: ArticleShort) => void }) {
  const [hover, handlers] = useHover();
  return (
    <section aria-label="Tóm tắt bằng video" className="w-36 [@media(max-height:840px)]:w-24">
      <button type="button" onClick={() => onOpen(first)} {...handlers} aria-label={`Xem video: ${first.title}`} className="group block w-full text-left">
        <Still short={first} hover={hover} className="w-full" />
        <span className="mt-2.5 line-clamp-2 block text-[13px] font-semibold leading-snug text-zinc-800 group-hover:text-primary dark:text-slate-100">{first.title}</span>
      </button>
      {rest.length > 0 && (
        <div className="mt-2.5 flex gap-2">
          {rest.map(s => {
            const poster = shortPoster(s);
            return (
              <button key={s.id} type="button" onClick={() => onOpen(s)} title={s.title} aria-label={`Xem video: ${s.title}`}
                className="relative grid h-14 w-8 place-items-center overflow-hidden rounded-lg bg-zinc-900 text-white ring-1 ring-black/10 transition hover:ring-2 hover:ring-primary dark:ring-white/15">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {poster && <img src={poster} alt="" className="absolute inset-0 h-full w-full object-cover" />}
                <Play className="relative h-3 w-3 fill-current drop-shadow" />
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** One of several videos: the still with its title under it. */
function Tile({ short, onOpen }: { short: ArticleShort; onOpen: () => void }) {
  const [hover, handlers] = useHover();
  return (
    <li className="w-[132px] shrink-0 snap-start sm:w-[150px]">
      <button type="button" onClick={onOpen} {...handlers} aria-label={`Xem video: ${short.title}`} className="group block w-full text-left">
        <Still short={short} hover={hover} className="w-full" />
        <span className="mt-2.5 line-clamp-2 block text-sm font-semibold leading-snug text-zinc-900 group-hover:text-primary dark:text-white">{short.title}</span>
      </button>
    </li>
  );
}

function Still({ short, hover, className }: { short: ArticleShort; hover: boolean; className: string }) {
  const poster = shortPoster(short);
  const playing = hover && !!short.videoUrl;
  return (
    <span className={cn('relative block aspect-[9/16] shrink-0 overflow-hidden rounded-2xl bg-zinc-900 shadow-[0_14px_30px_-14px_rgb(15_23_42/0.55)] ring-1 ring-black/10 dark:ring-white/15', className)}>
      {poster
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={poster} alt="" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
        : <Clapperboard className="absolute left-1/2 top-1/3 h-6 w-6 -translate-x-1/2 -translate-y-1/2 text-zinc-600" />}
      {short.videoUrl && <HoverVideo src={short.videoUrl} active={hover} />}
      <span className={cn('absolute left-1/2 top-1/2 grid h-12 w-12 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-zinc-900 shadow-lg backdrop-blur transition duration-300 group-hover:scale-105', playing && 'opacity-0')}>
        <Play className="ml-0.5 h-5 w-5 fill-current" />
      </span>
    </span>
  );
}
