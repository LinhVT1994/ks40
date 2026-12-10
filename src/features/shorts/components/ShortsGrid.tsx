'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronLeft, ChevronRight, Clapperboard, Eye, Flame, Play, Sparkles, Users } from 'lucide-react';
import Avatar from '@/components/shared/Avatar';
import type { FeedShort } from '../actions';
import { shortPoster } from '../media';
import HoverVideo, { canHover } from './HoverVideo';

/*
 * /shorts: on the first page a hero (the most watched short playing, what Shorts is, the top five), then topic chips
 * and the grid of shorts, newest first, a page at a time. A card opens the short's watch page.
 */

type Topic = { id: string; slug: string; label: string; color: string | null; count: number };
type Highlights = { top: FeedShort[]; shorts: number; views: number; authors: number };

const NEW_FOR = 48 * 3600_000;
const fmt = (n: number) => n.toLocaleString('vi-VN');
const compact = (n: number) => new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 1 }).format(n);

export default function ShortsGrid({ shorts, total, page, totalPages, topics, topic, highlights, now }: {
  shorts: FeedShort[]; total: number; page: number; totalPages: number;
  topics: Topic[]; topic: string | null; highlights: Highlights | null; now: number;
}) {
  const current = topics.find(t => t.slug === topic);
  return (
    <div className="space-y-8">
      {highlights && highlights.top.length > 0 ? <Hero h={highlights} /> : (
        <header>
          <h1 className="flex items-center gap-2 font-display text-2xl font-semibold text-zinc-900 dark:text-white">
            <Clapperboard className="h-6 w-6 text-primary" /> Shorts{current && <span className="text-zinc-400">· {current.label}</span>}
          </h1>
          <p className="mt-1 text-sm text-zinc-500">Video ngắn tóm tắt bài viết: xem trong một phút, rồi đọc bài đầy đủ.</p>
        </header>
      )}

      <section aria-label="Danh sách Short" className="space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="flex items-baseline gap-2 font-display text-xl font-semibold text-zinc-900 dark:text-white">
            {current ? current.label : 'Mới nhất'}
            <span className="text-sm font-normal text-zinc-400">{fmt(total)} Short</span>
          </h2>
          {topics.length > 0 && <TopicChips topics={topics} topic={topic} />}
        </div>

        {shorts.length === 0 ? (
          <div className="grid place-items-center rounded-3xl border border-dashed border-zinc-200 px-6 py-20 text-center text-zinc-500 dark:border-white/10">
            <div>
              <Clapperboard className="mx-auto mb-3 h-10 w-10 text-zinc-300 dark:text-zinc-600" />
              <p className="text-lg font-medium text-zinc-800 dark:text-zinc-200">Chưa có Short nào</p>
              <p className="mt-1 text-sm">Các video tóm tắt bài viết sẽ xuất hiện ở đây.</p>
            </div>
          </div>
        ) : (
          <ul className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {shorts.map(s => <GridCard key={s.id} s={s} isNew={!!s.publishedAt && now - new Date(s.publishedAt).getTime() < NEW_FOR} />)}
          </ul>
        )}
        <Pager page={page} totalPages={totalPages} topic={topic} />
      </section>
    </div>
  );
}

/** The top of the first page: the most watched short playing, what Shorts is, and the top five. */
function Hero({ h }: { h: Highlights }) {
  const [lead, ...rest] = h.top;
  const poster = shortPoster(lead);
  return (
    <section aria-label="Nổi bật" className="relative isolate overflow-hidden rounded-[32px] bg-zinc-950 p-5 text-white sm:p-7 lg:p-8">
      {/* The lead short's picture, blurred, as the light behind everything */}
      {poster && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={poster} alt="" aria-hidden className="absolute inset-0 -z-10 h-full w-full scale-125 object-cover opacity-50 blur-3xl saturate-150" />
      )}
      <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_left,rgba(255,255,255,0.08),transparent_55%),linear-gradient(to_right,rgba(9,9,11,0.55),rgba(9,9,11,0.85))]" />

      <div className="grid items-center gap-7 lg:grid-cols-[auto_minmax(0,1fr)_300px] lg:gap-10">
        {/* The lead short, playing without sound */}
        <Link href={`/shorts/${lead.id}`} aria-label={`Xem: ${lead.title}`}
          className="group relative mx-auto aspect-[9/16] h-[380px] overflow-hidden rounded-[26px] bg-black shadow-[0_30px_60px_-20px_rgba(0,0,0,0.8)] ring-1 ring-white/15 transition-transform duration-500 hover:-translate-y-1 sm:h-[440px] lg:mx-0">
          {lead.videoUrl
            ? <video src={lead.videoUrl} poster={poster ?? undefined} autoPlay muted loop playsInline preload="metadata" aria-hidden className="absolute inset-0 h-full w-full object-cover" />
            // eslint-disable-next-line @next/next/no-img-element
            : poster && <img src={poster} alt="" className="absolute inset-0 h-full w-full object-cover" />}
          <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-bold text-zinc-900 shadow">
            <Flame className="h-3.5 w-3.5 text-orange-500" /> Xem nhiều nhất
          </span>
          <span className="absolute inset-0 grid place-items-center opacity-0 transition-opacity group-hover:opacity-100">
            <span className="grid h-16 w-16 place-items-center rounded-full bg-white/25 ring-2 ring-white/40 backdrop-blur-md">
              <Play className="ml-1 h-7 w-7 fill-white text-white" />
            </span>
          </span>
          <span className="absolute inset-x-0 bottom-0 block bg-gradient-to-t from-black/90 via-black/40 to-transparent p-4 pt-16">
            <span className="line-clamp-2 font-display text-base font-semibold leading-snug">{lead.title}</span>
            <span className="mt-2 flex items-center gap-2 text-xs text-white/75">
              <Avatar src={lead.author.image} name={lead.author.name} size={20} />
              <span className="truncate">{lead.author.name ?? 'Tác giả'}</span>
              <span aria-hidden className="text-white/40">·</span>
              <Eye className="h-3 w-3 shrink-0" /> {fmt(lead.viewCount)}
            </span>
          </span>
        </Link>

        {/* What Shorts is */}
        <div className="min-w-0 text-center lg:text-left">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white/85 ring-1 ring-white/15 backdrop-blur">
            <Clapperboard className="h-3.5 w-3.5" /> Lenote Shorts
          </p>
          <h1 className="mt-4 font-display text-3xl font-bold leading-[1.15] tracking-tight text-white sm:text-4xl xl:text-5xl dark:text-white">
            Hiểu một bài viết<br className="hidden sm:block" /> trong <span className="bg-gradient-to-r from-amber-200 via-pink-300 to-violet-300 bg-clip-text text-transparent">60 giây</span>
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-white/70 sm:text-base lg:mx-0">
            Video ngắn do tác giả tự làm: xem ý chính trước, thấy hay thì đọc bài đầy đủ.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
            <Link href={`/shorts/${lead.id}`}
              className="group/cta inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-zinc-900 shadow-lg shadow-black/30 transition-transform hover:scale-[1.03] active:scale-[0.98]">
              <Play className="h-4 w-4 fill-current" /> Xem liên tục
              <ArrowRight className="h-4 w-4 transition-transform group-hover/cta:translate-x-0.5" />
            </Link>
          </div>
          <dl className="mt-7 flex flex-wrap justify-center gap-x-8 gap-y-3 lg:justify-start">
            <Stat icon={Clapperboard} value={fmt(h.shorts)} label="Short" />
            <Stat icon={Eye} value={compact(h.views)} label="lượt xem" />
            <Stat icon={Users} value={fmt(h.authors)} label="tác giả" />
          </dl>
        </div>

        {/* The top five */}
        {rest.length > 0 && (
          <div className="rounded-3xl bg-white/[0.06] p-3 ring-1 ring-white/10 backdrop-blur-md">
            <p className="flex items-center gap-1.5 px-2 pb-2 pt-1 text-xs font-semibold uppercase tracking-wider text-white/60">
              <Sparkles className="h-3.5 w-3.5" /> Top xem nhiều
            </p>
            <ol className="space-y-1">
              {h.top.map((s, i) => {
                const p = shortPoster(s);
                return (
                  <li key={s.id}>
                    <Link href={`/shorts/${s.id}`} className="group flex items-center gap-3 rounded-2xl p-2 transition-colors hover:bg-white/10">
                      <span className={`w-5 shrink-0 text-center font-display text-lg font-bold tabular-nums ${i === 0 ? 'text-amber-300' : 'text-white/35'}`}>{i + 1}</span>
                      <span className="relative aspect-[9/16] w-9 shrink-0 overflow-hidden rounded-lg bg-black ring-1 ring-white/10">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {p && <img src={p} alt="" loading="lazy" className="h-full w-full object-cover" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 text-[13px] font-semibold leading-snug text-white/90 group-hover:text-white">{s.title}</span>
                        <span className="mt-0.5 flex items-center gap-1 text-[11px] text-white/50"><Eye className="h-3 w-3" /> {fmt(s.viewCount)}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          </div>
        )}
      </div>
    </section>
  );
}

function Stat({ icon: Icon, value, label }: { icon: React.ElementType; value: string; label: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-white/10 ring-1 ring-white/10"><Icon className="h-4 w-4 text-white/80" /></span>
      <div className="text-left">
        <dd className="font-display text-lg font-bold leading-none tabular-nums">{value}</dd>
        <dt className="mt-1 text-[11px] text-white/55">{label}</dt>
      </div>
    </div>
  );
}

const hrefFor = (p: number, topic: string | null) => {
  const q = new URLSearchParams();
  if (topic) q.set('topic', topic);
  if (p > 1) q.set('page', String(p));
  const s = q.toString();
  return s ? `/shorts?${s}` : '/shorts';
};

/** "All" and one chip per topic that has shorts. */
function TopicChips({ topics, topic }: { topics: Topic[]; topic: string | null }) {
  const chip = 'inline-flex h-9 shrink-0 items-center gap-2 rounded-full px-3.5 text-sm font-medium transition-colors';
  const on = 'bg-zinc-900 text-white shadow-sm dark:bg-white dark:text-zinc-900';
  const off = 'bg-white text-zinc-600 ring-1 ring-zinc-200 hover:text-zinc-900 hover:ring-zinc-300 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10 dark:hover:text-white';
  return (
    <nav aria-label="Chủ đề" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <Link href="/shorts" aria-current={!topic ? 'page' : undefined} className={`${chip} ${!topic ? on : off}`}>Tất cả</Link>
      {topics.map(t => (
        <Link key={t.id} href={hrefFor(1, t.slug)} aria-current={topic === t.slug ? 'page' : undefined} className={`${chip} ${topic === t.slug ? on : off}`}>
          <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: t.color ?? '#64748b' }} />
          {t.label}
          <span className={`text-xs tabular-nums ${topic === t.slug ? 'opacity-70' : 'text-zinc-400'}`}>{t.count}</span>
        </Link>
      ))}
    </nav>
  );
}

function GridCard({ s, isNew }: { s: FeedShort; isNew: boolean }) {
  const [hover, setHover] = useState(false);
  const poster = shortPoster(s);
  return (
    <li>
      <Link href={`/shorts/${s.id}`} aria-label={s.title}
        className="group block rounded-[20px] transition-transform duration-300 hover:-translate-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        onMouseEnter={() => { if (canHover()) setHover(true); }} onMouseLeave={() => setHover(false)}>
        <div className="relative aspect-[9/16] overflow-hidden rounded-[20px] bg-zinc-900 shadow-sm ring-1 ring-black/5 transition-shadow duration-300 group-hover:shadow-[0_20px_40px_-16px_rgba(0,0,0,0.5)] dark:ring-white/10">
          {poster
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={poster} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.05]" />
            : <Clapperboard className="absolute left-1/2 top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 text-zinc-600" />}
          {s.videoUrl && <HoverVideo src={s.videoUrl} active={hover} />}
          {/* Inside the frame, at the bottom: the title, then who made it and its views */}
          <span className="absolute inset-x-0 bottom-0 block bg-gradient-to-t from-black/90 via-black/50 to-transparent p-3 pt-16 text-white">
            <span className="mb-2 line-clamp-2 text-[13px] font-semibold leading-snug [text-shadow:0_1px_6px_rgba(0,0,0,0.6)] sm:text-sm">{s.title}</span>
            <span className="flex min-w-0 items-center gap-2">
              <span className="shrink-0 rounded-full ring-2 ring-white/40"><Avatar src={s.author.image} name={s.author.name} size={22} /></span>
              <span className="min-w-0 flex-1 truncate text-xs font-medium text-white/90">{s.author.name ?? 'Tác giả'}</span>
              <span className="flex shrink-0 items-center gap-1 text-[11px] font-medium text-white/80"><Eye className="h-3 w-3" /> {compact(s.viewCount)}</span>
            </span>
          </span>
          <span className={`absolute inset-x-2 top-2 flex items-start gap-1.5 transition-opacity ${hover ? 'opacity-0' : ''}`}>
            {isNew && <span className="rounded-full bg-gradient-to-r from-pink-500 to-orange-400 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white shadow">Mới</span>}
            {s.topic && <span className="min-w-0 truncate rounded-full bg-black/45 px-2 py-0.5 text-[10px] font-medium text-white ring-1 ring-white/15 backdrop-blur">{s.topic.label}</span>}
          </span>
          <span className="absolute inset-0 grid place-items-center opacity-0 transition-opacity duration-300 group-hover:opacity-100">
            <span className="grid h-12 w-12 scale-90 place-items-center rounded-full bg-white/25 ring-2 ring-white/40 backdrop-blur-md transition-transform duration-300 group-hover:scale-100">
              <Play className="ml-0.5 h-5 w-5 fill-white text-white" />
            </span>
          </span>
        </div>
      </Link>
    </li>
  );
}

/** Page numbers under the grid: the first, the last, and two on each side of the current page. */
function Pager({ page, totalPages, topic }: { page: number; totalPages: number; topic: string | null }) {
  if (totalPages <= 1) return null;
  const nums: (number | '…')[] = [];
  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || Math.abs(p - page) <= 2) nums.push(p);
    else if (nums[nums.length - 1] !== '…') nums.push('…');
  }
  const box = 'grid h-10 min-w-10 place-items-center rounded-full px-2 text-sm font-semibold transition-colors';
  const arrow = `${box} bg-white text-zinc-600 ring-1 ring-zinc-200 hover:text-primary hover:ring-primary/40 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10`;
  return (
    <nav aria-label="Phân trang" className="flex items-center justify-center gap-1.5 pt-6">
      {page > 1
        ? <Link href={hrefFor(page - 1, topic)} aria-label="Trang trước" className={arrow}><ChevronLeft className="h-5 w-5" /></Link>
        : <span aria-hidden className={`${arrow} pointer-events-none opacity-30`}><ChevronLeft className="h-5 w-5" /></span>}
      {nums.map((n, i) => n === '…'
        ? <span key={`gap-${i}`} className="px-1 text-zinc-400">…</span>
        : <Link key={n} href={hrefFor(n, topic)} aria-current={n === page ? 'page' : undefined}
            className={`${box} ${n === page ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900' : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-white/5 dark:hover:text-white'}`}>{n}</Link>)}
      {page < totalPages
        ? <Link href={hrefFor(page + 1, topic)} aria-label="Trang sau" className={arrow}><ChevronRight className="h-5 w-5" /></Link>
        : <span aria-hidden className={`${arrow} pointer-events-none opacity-30`}><ChevronRight className="h-5 w-5" /></span>}
    </nav>
  );
}
