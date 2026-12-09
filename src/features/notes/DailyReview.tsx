'use client';

/*
 * Ôn lại hôm nay: a few passages the member highlighted or noted, chosen afresh each day (dailyReview), as cards
 * to flip. The front asks "do you remember?" with where it came from; the back shows the passage and what was
 * written. "Nhớ rồi" puts a card away for the day (kept in this browser).
 */
import { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { RotateCcw } from 'lucide-react';
import { paperOf, plainText, tiltOf } from './lib';
import { play } from './sounds';
import type { NotebookItem } from './server';

const KEY = 'lenote:note-review';
const today = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

/** The cards put away today, as "<day>:<id>,<id>". */
function readDone(): string {
  try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; }
}
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };
function doneIds(raw: string): string[] {
  const [day, ids] = raw.split(':');
  return day === today() && ids ? ids.split(',') : [];
}
function putAway(id: string) {
  const ids = [...doneIds(readDone()), id];
  try { localStorage.setItem(KEY, `${today()}:${ids.join(',')}`); } catch { /* this page only */ }
  listeners.forEach(l => l());
}
function resetDone() {
  try { localStorage.removeItem(KEY); } catch { /* this page only */ }
  listeners.forEach(l => l());
}

export default function DailyReview({ items, go }: { items: NotebookItem[]; go: (path: string) => string }) {
  const raw = useSyncExternalStore(subscribe, readDone, () => '');
  const done = doneIds(raw);
  const left = items.filter(i => !done.includes(i.id));

  return (
    <section className="mt-12" aria-labelledby="review-title">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id="review-title" className="text-xl font-semibold tracking-tight text-ink">Ôn lại hôm nay <span aria-hidden>🔁</span></h2>
        <p className="note-hand text-[18px] text-muted">
          {left.length ? `${left.length} đoạn bạn từng ghi, lật thẻ xem còn nhớ không nhé` : 'Xong hết rồi, mai có thẻ mới 🎉'}
        </p>
        {done.length > 0 && (
          <button type="button" onClick={resetDone} className="ml-auto flex items-center gap-1 text-[13px] text-muted hover:text-ink">
            <RotateCcw size={13} />Ôn lại từ đầu
          </button>
        )}
      </div>
      {/* On a phone the cards are a row to swipe through, not a tall stack. */}
      {left.length > 0 && (
        <div className="-mx-5 mt-6 flex snap-x snap-mandatory gap-5 overflow-x-auto px-5 pb-4 pt-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-8 sm:overflow-visible sm:px-0 lg:grid-cols-3">
          {left.map(i => <ReviewCard key={i.id} item={i} go={go} />)}
        </div>
      )}
    </section>
  );
}

function ReviewCard({ item, go }: { item: NotebookItem; go: (path: string) => string }) {
  const [open, setOpen] = useState(false);
  const paper = paperOf(item.color);
  const text = plainText(item.text);
  const tilt = tiltOf(item.id, 1.5);
  const face = 'absolute inset-0 flex flex-col rounded-[3px] px-6 py-5 [backface-visibility:hidden]';

  return (
    <div className="h-56 w-[80%] shrink-0 snap-center [perspective:1200px] sm:w-auto" style={{ rotate: `${tilt}deg` }}>
      <div className={`relative h-full w-full transition-transform duration-500 [transform-style:preserve-3d] motion-reduce:transition-none ${open ? '[transform:rotateY(180deg)]' : ''}`}>
        {/* The front: where it came from, and a question. */}
        <button type="button" onClick={() => { setOpen(true); play('stick'); }} aria-label={`Lật thẻ: ${item.source.title}`}
          className={`${face} note-paper items-center justify-center text-center shadow-[0_16px_30px_-18px_rgb(0_0_0/0.45)] transition hover:-translate-y-1`}
          style={{ ['--paper' as string]: paper.bg, color: paper.ink }}>
          <span className="text-4xl" aria-hidden>{paper.emoji}</span>
          <span className="note-hand mt-3 text-[22px] leading-tight">Còn nhớ mình ghi gì ở…</span>
          <span className="mt-2 line-clamp-2 text-[13.5px] font-semibold opacity-75">{item.source.title}</span>
          <span className="note-hand mt-3 text-[15px] opacity-55">bấm để lật ↻</span>
        </button>
        {/* The back: the passage and what was written about it. */}
        <div className={`${face} note-paper overflow-hidden shadow-[0_16px_30px_-18px_rgb(0_0_0/0.45)] [transform:rotateY(180deg)]`}
          style={{ ['--paper' as string]: paper.bg, color: paper.ink }} aria-hidden={!open}>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {item.quote && <p className="border-l-[3px] pl-3 text-[14px] italic leading-relaxed opacity-75" style={{ borderColor: paper.dot }}>“{item.quote.length > 220 ? item.quote.slice(0, 220) + '…' : item.quote}”</p>}
            {text && <p className="note-hand mt-2 whitespace-pre-wrap text-[19px] leading-snug">{text.length > 260 ? text.slice(0, 260) + '…' : text}</p>}
          </div>
          <div className="mt-3 flex items-center gap-2 text-[13px]">
            <Link href={go(item.href)} tabIndex={open ? 0 : -1} className="min-w-0 truncate opacity-70 hover:underline hover:opacity-100">↳ Mở chỗ đó</Link>
            <button type="button" tabIndex={open ? 0 : -1} onClick={() => setOpen(false)} className="ml-auto rounded-full px-2 py-1 opacity-60 hover:bg-black/10 hover:opacity-100">Úp lại</button>
            <button type="button" tabIndex={open ? 0 : -1} onClick={() => { play('thread'); putAway(item.id); }}
              className="note-hand rounded-full bg-black/10 px-3 py-0.5 text-[16px] font-medium hover:bg-black/20">Nhớ rồi ✓</button>
          </div>
        </div>
      </div>
    </div>
  );
}
