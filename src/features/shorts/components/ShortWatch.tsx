'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check, ChevronDown, ChevronUp, Clapperboard, Eye, FileText, LayoutGrid, Plus, Share2, Volume2, VolumeX, Youtube } from 'lucide-react';
import { toast } from 'sonner';
import Avatar from '@/components/shared/Avatar';
import { toggleFollowAction } from '@/features/member/actions/follow';
import { recordShortViewAction, type FeedShort } from '../actions';
import { shortPoster } from '../media';
import { youTubeShortUrl } from '../youtube';
import ShortPlayer from './ShortPlayer';

/*
 * Watching one short: the video on the left, and beside it what it is (title, author, the article it sums up) and the
 * shorts that come next. ↑ ↓ (or j k) go to the one before or after, m turns the sound on or off.
 */

type Viewer = { viewerId: string | null; following: string[] };

export default function ShortWatch({ short: s, prev, next, upNext, viewer }: {
  short: FeedShort; prev: string | null; next: string | null; upNext: FeedShort[]; viewer: Viewer;
}) {
  const router = useRouter();
  const [muted, setMuted] = useState(true);

  // A view once it has played for 3 seconds.
  useEffect(() => {
    const t = setTimeout(() => recordShortViewAction(s.id), 3000);
    return () => clearTimeout(t);
  }, [s.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, [contenteditable="true"]')) return;
      if (['ArrowDown', 'ArrowRight', 'j'].includes(e.key) && next) { e.preventDefault(); router.push(`/shorts/${next}`); }
      else if (['ArrowUp', 'ArrowLeft', 'k'].includes(e.key) && prev) { e.preventDefault(); router.push(`/shorts/${prev}`); }
      else if (e.key === 'm') setMuted(m => !m);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev, router]);

  const share = async () => {
    const url = `${window.location.origin}/shorts/${s.id}`;
    if (navigator.share) {
      try { await navigator.share({ title: s.title, url }); } catch { /* closed */ }
      return;
    }
    await navigator.clipboard.writeText(url);
    toast.success('Đã sao chép link Short');
  };

  const H = 'lg:h-[min(calc(100dvh-7.5rem),780px)]';
  return (
    <div className="mx-auto flex max-w-[1080px] flex-col items-center gap-6 lg:flex-row lg:items-stretch lg:justify-center lg:gap-5">
      {/* The video */}
      <div className={`relative aspect-[9/16] w-full max-w-[440px] shrink-0 overflow-hidden rounded-[28px] bg-black shadow-[0_24px_60px_-24px_rgba(0,0,0,0.55)] ring-1 ring-black/5 lg:w-auto lg:max-w-none ${H} dark:ring-white/10`}>
        {s.videoUrl || s.youtubeId ? <ShortPlayer key={s.id} short={s} muted={muted} /> : null}
        <button type="button" onClick={() => setMuted(m => !m)} aria-label={muted ? 'Bật tiếng' : 'Tắt tiếng'}
          className="absolute inset-0 z-10 cursor-pointer bg-gradient-to-t from-black/70 via-transparent via-30% to-transparent" />
        {muted && (
          <span key={`hint-${s.id}`} className="lenote-fade-hint pointer-events-none absolute right-3 top-3 z-20 flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-medium text-white ring-1 ring-white/10 backdrop-blur-md">
            <VolumeX className="h-3 w-3" /> Chạm để bật tiếng
          </span>
        )}
        {/* Who made it, over the video */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 p-4 pb-5 text-white">
          <p className="line-clamp-2 font-display text-base font-semibold leading-snug [text-shadow:0_1px_8px_rgba(0,0,0,0.5)]">{s.title}</p>
          <div className="mt-1.5 flex items-center gap-1.5 text-xs text-white/75">
            <Avatar src={s.author.image} name={s.author.name} size={20} />
            <span className="truncate">{s.author.name ?? 'Tác giả'}</span>
            <span aria-hidden className="text-white/40">·</span>
            <Eye className="h-3 w-3 shrink-0" /> {s.viewCount.toLocaleString('vi-VN')}
          </div>
        </div>
      </div>

      {/* Round buttons beside the video: up and down the list, sound, share */}
      <div className="flex shrink-0 flex-row items-center justify-center gap-2.5 lg:flex-col lg:justify-between lg:py-1">
        <div className="flex gap-2.5 lg:flex-col">
          <StepLink id={prev} label="Short trước (↑)"><ChevronUp className="h-5 w-5" /></StepLink>
          <StepLink id={next} label="Short tiếp theo (↓)"><ChevronDown className="h-5 w-5" /></StepLink>
        </div>
        <div className="flex gap-2.5 lg:flex-col">
          <Pill onClick={() => setMuted(m => !m)} label={muted ? 'Bật tiếng (M)' : 'Tắt tiếng (M)'}>
            {muted ? <VolumeX className="h-[18px] w-[18px]" /> : <Volume2 className="h-[18px] w-[18px]" />}
          </Pill>
          <Pill onClick={share} label="Chia sẻ"><Share2 className="h-[18px] w-[18px]" /></Pill>
          {s.youtubeId && (
            <a href={youTubeShortUrl(s.youtubeId)} target="_blank" rel="noopener noreferrer" title="Xem trên YouTube" aria-label="Xem trên YouTube" className={PILL}>
              <Youtube className="h-[18px] w-[18px]" />
            </a>
          )}
        </div>
      </div>

      {/* What it is, and what comes next: a panel as tall as the video */}
      <aside className={`flex w-full max-w-[440px] flex-col overflow-hidden rounded-[28px] border border-zinc-200/80 bg-white/80 shadow-sm backdrop-blur lg:w-[380px] lg:max-w-none ${H} dark:border-white/10 dark:bg-white/[0.03]`}>
        <div className="space-y-4 border-b border-zinc-100 p-5 dark:border-white/5">
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <Link href="/shorts" className="inline-flex items-center gap-1 font-semibold hover:text-primary"><LayoutGrid className="h-3.5 w-3.5" /> Shorts</Link>
            {s.topic && <><span aria-hidden className="text-zinc-300">/</span><Link href={`/topics/${s.topic.slug}`} className="truncate hover:text-primary">{s.topic.label}</Link></>}
          </div>
          <Author s={s} viewer={viewer} />
          <div>
            <h1 className="font-display text-xl font-semibold leading-snug text-zinc-900 dark:text-white">{s.title}</h1>
            {s.caption && <p className="mt-1.5 text-sm leading-relaxed text-zinc-600 dark:text-slate-300">{s.caption}</p>}
          </div>
          {s.article && (
            <Link href={`/article/${s.article.slug}`}
              className="group/cta flex items-center gap-3 rounded-2xl bg-zinc-50 p-3 ring-1 ring-zinc-200/70 transition-colors hover:bg-zinc-100 hover:ring-primary/40 dark:bg-white/5 dark:ring-white/10 dark:hover:bg-white/10">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand text-white"><FileText className="h-5 w-5" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[11px] font-medium uppercase tracking-wide text-zinc-500">Đọc bài đầy đủ · {s.article.readTime} phút</span>
                <span className="block truncate text-sm font-semibold text-zinc-900 dark:text-white">{s.article.title}</span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-zinc-400 transition-transform group-hover/cta:translate-x-0.5 group-hover/cta:text-primary" />
            </Link>
          )}
        </div>

        {upNext.length > 0 && (
          <section aria-label="Short tiếp theo" className="flex min-h-0 flex-1 flex-col">
            <h2 className="px-5 pb-2 pt-4 text-xs font-semibold uppercase tracking-wide text-zinc-500">Tiếp theo</h2>
            <ul className="no-scrollbar min-h-0 flex-1 space-y-1 overflow-y-auto px-2.5 pb-3">
              {upNext.map(n => <UpNextRow key={n.id} s={n} />)}
            </ul>
          </section>
        )}
      </aside>
    </div>
  );
}

/** Who made it: avatar, name, handle, and a follow button. */
function Author({ s, viewer }: { s: FeedShort; viewer: Viewer }) {
  const [following, setFollowing] = useState(() => viewer.following.includes(s.author.id));
  const [pending, setPending] = useState(false);
  const href = `/@${s.author.username ?? s.author.id}`;
  const own = viewer.viewerId === s.author.id;
  const follow = async () => {
    setPending(true);
    try {
      const r = await toggleFollowAction(s.author.id);
      if (!r.success) { toast.error('Không theo dõi được, thử lại sau.'); return; }
      setFollowing(!!r.isFollowing);
      toast.success(r.isFollowing ? 'Đã theo dõi' : 'Đã bỏ theo dõi');
    } finally { setPending(false); }
  };
  const btn = 'inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-3.5 text-xs font-semibold transition-colors disabled:opacity-60';
  return (
    <div className="flex items-center gap-3">
      <Link href={href} className="shrink-0" aria-label={s.author.name ?? 'Tác giả'}><Avatar src={s.author.image} name={s.author.name} size={40} /></Link>
      <div className="min-w-0 flex-1">
        <Link href={href} className="block truncate text-sm font-semibold text-zinc-900 hover:underline dark:text-white">{s.author.name ?? 'Tác giả'}</Link>
        {s.author.username && <p className="truncate text-xs text-zinc-500">@{s.author.username}</p>}
      </div>
      {!own && (viewer.viewerId ? (
        <button type="button" onClick={follow} disabled={pending} aria-pressed={following}
          className={`${btn} ${following ? 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-white/10 dark:text-slate-200' : 'bg-brand text-white hover:opacity-90'}`}>
          {following ? <><Check className="h-3.5 w-3.5" /> Đang theo dõi</> : <><Plus className="h-3.5 w-3.5" /> Theo dõi</>}
        </button>
      ) : (
        <Link href="/login" className={`${btn} bg-brand text-white hover:opacity-90`}><Plus className="h-3.5 w-3.5" /> Theo dõi</Link>
      ))}
    </div>
  );
}

function UpNextRow({ s }: { s: FeedShort }) {
  const poster = shortPoster(s);
  return (
    <li>
      <Link href={`/shorts/${s.id}`} className="group flex items-center gap-3 rounded-xl p-2 transition-colors hover:bg-zinc-100 dark:hover:bg-white/5">
        <span className="relative aspect-[9/16] w-12 shrink-0 overflow-hidden rounded-lg bg-zinc-900 ring-1 ring-black/5 dark:ring-white/10">
          {poster
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={poster} alt="" loading="lazy" className="h-full w-full object-cover" />
            : <Clapperboard className="absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 text-zinc-600" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-[13px] font-semibold leading-snug text-zinc-800 group-hover:text-primary dark:text-slate-100">{s.title}</span>
          <span className="mt-1 flex items-center gap-1.5 text-[11px] text-zinc-500">
            <span className="truncate">{s.author.name ?? 'Tác giả'}</span>
            <span aria-hidden>·</span>
            <Eye className="h-3 w-3 shrink-0" /> {s.viewCount.toLocaleString('vi-VN')}
          </span>
        </span>
      </Link>
    </li>
  );
}

const PILL = 'grid h-11 w-11 place-items-center rounded-full border border-zinc-200 bg-white text-zinc-600 shadow-sm transition-colors hover:border-primary hover:text-primary dark:border-white/10 dark:bg-white/5 dark:text-slate-300';

function Pill({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" title={label} aria-label={label} onClick={onClick} className={PILL}>{children}</button>;
}

function StepLink({ id, label, children }: { id: string | null; label: string; children: React.ReactNode }) {
  const cls = 'grid h-11 w-11 place-items-center rounded-full border border-zinc-200 bg-white text-zinc-700 shadow-sm transition-colors dark:border-white/10 dark:bg-white/5 dark:text-slate-200';
  if (!id) return <span aria-hidden className={`${cls} opacity-30`}>{children}</span>;
  return <Link href={`/shorts/${id}`} title={label} aria-label={label} className={`${cls} hover:border-primary hover:text-primary`}>{children}</Link>;
}
