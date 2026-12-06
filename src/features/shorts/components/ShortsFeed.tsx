'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, ChevronLeft, ChevronRight, Clapperboard, Eye, FileText, Plus, Share2, Volume2, VolumeX, Youtube } from 'lucide-react';
import { toast } from 'sonner';
import Avatar from '@/components/shared/Avatar';
import { toggleFollowAction } from '@/features/member/actions/follow';
import { recordShortViewAction, type FeedShort } from '../actions';
import { shortPoster } from '../media';
import { youTubeShortUrl } from '../youtube';
import ShortPlayer from './ShortPlayer';

/*
 * The /shorts feed, flipped sideways: the short playing sits in the middle, the one before and the one after peek in
 * on its left and right. Click a side one, press ← →, scroll or swipe to flip. Only the short in the middle has a
 * player (YouTube's, or a <video> for a file uploaded to Lenote); the others are still images. Every short leads back
 * to the article it sums up.
 */

type Viewer = { viewerId: string | null; postHref: string | null; following: string[] };


export default function ShortsFeed({ shorts, viewer }: { shorts: FeedShort[]; viewer: Viewer }) {
  const [active, setActive] = useState(0);
  const [muted, setMuted] = useState(true);
  const counted = useRef(new Set<string>());
  // Authors the viewer follows; shared by every short of the same author.
  const [following, setFollowing] = useState(() => new Set(viewer.following));
  const toggleFollow = async (authorId: string) => {
    const r = await toggleFollowAction(authorId);
    if (!r.success) { toast.error('Không theo dõi được, thử lại sau.'); return; }
    setFollowing(prev => {
      const next = new Set(prev);
      if (r.isFollowing) next.add(authorId); else next.delete(authorId);
      return next;
    });
    toast.success(r.isFollowing ? 'Đã theo dõi' : 'Đã bỏ theo dõi');
  };

  // Its own link in the address bar (to share), and a view once it has played for 3 seconds.
  const current = shorts[active];
  useEffect(() => {
    if (!current) return;
    const url = `/shorts/${current.id}`;
    if (window.location.pathname + window.location.search !== url) window.history.replaceState(null, '', url);
    if (counted.current.has(current.id)) return;
    const t = setTimeout(() => { counted.current.add(current.id); recordShortViewAction(current.id); }, 3000);
    return () => clearTimeout(t);
  }, [current]);

  // The feed takes the rest of the screen below the header, whose height changes (announcement bar, larger screens).
  const rootRef = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState<number | null>(null);
  useEffect(() => {
    const measure = () => {
      const el = rootRef.current;
      if (el) setTop(Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    const header = document.querySelector('header');
    if (header) ro.observe(header);
    window.addEventListener('resize', measure);
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); };
  }, []);

  const go = useCallback((step: number) => {
    setActive(a => Math.min(Math.max(a + step, 0), shorts.length - 1));
  }, [shorts.length]);

  // A scroll of the wheel or trackpad (either way) flips one short, then waits for the gesture to end.
  const wheelLock = useRef(0);
  const onWheel = (e: React.WheelEvent) => {
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(d) < 12 || Date.now() < wheelLock.current) return;
    wheelLock.current = Date.now() + 650;
    go(d > 0 ? 1 : -1);
  };
  // Swipe left or right on a touch screen.
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; };
  const onTouchEnd = (e: React.TouchEvent) => {
    const t = touch.current;
    touch.current = null;
    if (!t) return;
    const dx = e.changedTouches[0].clientX - t.x, dy = e.changedTouches[0].clientY - t.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1);
    else if (Math.abs(dy) > 60) go(dy < 0 ? 1 : -1);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, [contenteditable="true"]')) return;
      if (['ArrowRight', 'ArrowDown', 'j', 'l'].includes(e.key)) { e.preventDefault(); go(1); }
      else if (['ArrowLeft', 'ArrowUp', 'k', 'h'].includes(e.key)) { e.preventDefault(); go(-1); }
      else if (e.key === 'm') setMuted(m => !m);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  const share = async (s: FeedShort) => {
    const url = `${window.location.origin}/shorts/${s.id}`;
    if (navigator.share) {
      try { await navigator.share({ title: s.title, url }); } catch { /* closed */ }
      return;
    }
    await navigator.clipboard.writeText(url);
    toast.success('Đã sao chép link Short');
  };

  return (
    <div ref={rootRef} style={{ '--feed-h': top === null ? 'calc(100dvh - 4.5rem)' : `calc(100dvh - ${top}px)` } as React.CSSProperties}
      className="relative flex h-[var(--feed-h)] w-full justify-center">
      {shorts.length === 0 ? (
        <div className="grid flex-1 place-items-center px-6 text-center text-zinc-500">
          <div>
            <Clapperboard className="mx-auto mb-3 h-10 w-10 text-zinc-300 dark:text-zinc-600" />
            <p className="text-lg font-medium text-zinc-800 dark:text-zinc-200">Chưa có Short nào</p>
            <p className="mt-1 text-sm">Các video tóm tắt bài viết sẽ xuất hiện ở đây.</p>
          </div>
        </div>
      ) : (
        // --w: the video's width (9:16 of its height); --step: how far the next short sits from the middle one.
        <div onWheel={onWheel} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}
          className="relative h-full w-full touch-none overflow-hidden [perspective:1400px] [--rot:55deg] md:[--rot:38deg] [--side-scale:1] [--step:100vw] md:[--side-scale:0.42] md:[--step:calc(var(--w)*0.71+24px)] md:[--w:calc((var(--feed-h)-40px)*9/16)]">
          {shorts.map((s, i) => {
            const offset = i - active;
            if (Math.abs(offset) > 2) return null;
            const isActive = offset === 0;
            const poster = shortPoster(s);
            return (
              <section key={s.id} aria-label={s.title}
                style={{
                  // Coverflow: the shorts on the sides turn their faces toward the middle one and sink back a little.
                  transform: `translate(-50%, -50%) translateX(calc(${offset} * var(--step))) translateZ(${isActive ? 0 : -60}px) rotateY(calc(${-Math.sign(offset)} * var(--rot))) scale(${isActive ? 1 : 'var(--side-scale)'})`,
                  opacity: isActive ? 1 : Math.abs(offset) === 1 ? undefined : 0,
                  zIndex: 10 - Math.abs(offset),
                }}
                className={`absolute left-1/2 top-1/2 h-full transition-[transform,opacity,filter] duration-700 ease-[cubic-bezier(.22,1,.36,1)] will-change-transform motion-reduce:transition-none md:h-[calc(var(--feed-h)-40px)] md:w-[var(--w)] max-md:w-screen ${Math.abs(offset) > 1 ? 'pointer-events-none' : ''}`}>
                <div className="relative h-full w-full overflow-hidden bg-black md:rounded-[28px] md:shadow-[0_18px_40px_-18px_rgba(0,0,0,0.45)] md:ring-1 md:ring-black/5 md:dark:shadow-[0_18px_40px_-16px_rgba(0,0,0,0.9)] md:dark:ring-white/10">
                  {isActive && (s.videoUrl || s.youtubeId) ? (
                    <ShortPlayer short={s} muted={muted} />
                  ) : poster ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={poster} alt="" className={`absolute inset-0 h-full w-full ${s.videoUrl ? 'object-contain' : 'object-cover'}`} />
                  ) : null}

                  {isActive ? (
                    <>
                      {/* Over the player: catches gestures (a YouTube frame would swallow them) and taps for sound */}
                      <button type="button" onClick={() => setMuted(m => !m)} aria-label={muted ? 'Bật tiếng' : 'Tắt tiếng'}
                        className="absolute inset-0 z-10 cursor-pointer bg-gradient-to-t from-black/85 via-black/10 via-40% to-black/30" />
                      {muted && (
                        <span key={s.id} className="lenote-fade-hint pointer-events-none absolute right-3 top-14 z-20 flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-medium text-white ring-1 ring-white/10 backdrop-blur-md md:top-3">
                          <VolumeX className="h-3 w-3" /> Chạm để bật tiếng
                        </span>
                      )}

                      {/* Who, what, and the way to the article */}
                      <div className="absolute inset-x-0 bottom-0 z-20 space-y-2.5 p-4 pb-5 pr-16 text-white md:pr-4">
                        <AuthorLine s={s} viewerId={viewer.viewerId} following={following.has(s.author.id)} onFollow={() => toggleFollow(s.author.id)} />
                        <div className="flex items-end gap-3">
                          <div className="min-w-0 flex-1">
                            <h2 className="line-clamp-2 font-display text-[15px] font-semibold leading-snug text-white [text-shadow:0_1px_8px_rgba(0,0,0,0.5)] dark:text-white">{s.title}</h2>
                            {s.caption && <p className="mt-1 line-clamp-1 text-xs text-white/70">{s.caption}</p>}
                          </div>
                          {s.article && (
                            <Link href={`/article/${s.article.slug}`} title={`Đọc bài: ${s.article.title} · ${s.article.readTime} phút`}
                              className="group/cta flex shrink-0 items-center gap-1.5 rounded-full bg-white py-1.5 pl-3 pr-2.5 text-xs font-semibold text-zinc-900 shadow-lg shadow-black/30 transition-transform hover:scale-[1.02] active:scale-[0.97]">
                              <FileText className="h-3.5 w-3.5 shrink-0" />
                              Đọc bài đầy đủ
                              <ArrowRight className="h-3.5 w-3.5 shrink-0 transition-transform group-hover/cta:translate-x-0.5" />
                            </Link>
                          )}
                        </div>
                      </div>

                      {/* Actions, inside the video on phones */}
                      <div className="absolute bottom-24 right-2.5 z-20 flex flex-col gap-2 md:hidden">
                        <Actions s={s} muted={muted} onMute={() => setMuted(m => !m)} onShare={() => share(s)} />
                      </div>
                    </>
                  ) : (
                    // A short on the side, small and dimmed: a click flips to it
                    <button type="button" onClick={() => setActive(i)} tabIndex={Math.abs(offset) === 1 ? 0 : -1}
                      aria-label={`${offset < 0 ? 'Short trước' : 'Short tiếp theo'}: ${s.title}`}
                      className="group/side absolute inset-0 z-10 cursor-pointer bg-black/40 transition-colors hover:bg-black/10">
                      <span className="absolute left-1/2 top-1/2 grid h-24 w-24 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white/20 ring-2 ring-white/30 backdrop-blur-md transition-transform group-hover/side:scale-110">
                        {offset < 0 ? <ChevronLeft className="h-12 w-12 text-white" /> : <ChevronRight className="h-12 w-12 text-white" />}
                      </span>
                    </button>
                  )}
                </div>
              </section>
            );
          })}

          {/* Where we are: one dot per short (up to a dozen) */}
          {shorts.length > 1 && shorts.length <= 12 && (
            <div className="pointer-events-none absolute bottom-1.5 left-1/2 z-20 hidden -translate-x-1/2 gap-1.5 md:flex">
              {shorts.map((s, i) => (
                <span key={s.id} className={`h-1.5 rounded-full transition-all duration-300 ${i === active ? 'w-5 bg-zinc-800 dark:bg-white' : 'w-1.5 bg-zinc-300 dark:bg-white/25'}`} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Who made the short: avatar, name and a follow button; under the name, their handle, the topic and the views. */
function AuthorLine({ s, viewerId, following, onFollow }: { s: FeedShort; viewerId: string | null; following: boolean; onFollow: () => Promise<void> }) {
  const [pending, setPending] = useState(false);
  const href = `/@${s.author.username ?? s.author.id}`;
  const own = viewerId === s.author.id;
  const follow = async () => {
    setPending(true);
    try { await onFollow(); } finally { setPending(false); }
  };
  const pill = 'inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition-colors disabled:opacity-60';
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Link href={href} className="shrink-0 rounded-full ring-2 ring-white/30 transition-shadow hover:ring-white/60" aria-label={s.author.name ?? 'Tác giả'}>
        <Avatar src={s.author.image} name={s.author.name} size={36} />
      </Link>
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-2">
          <Link href={href} className="truncate text-sm font-semibold text-white [text-shadow:0_1px_6px_rgba(0,0,0,0.5)] hover:underline">
            {s.author.name ?? 'Tác giả'}
          </Link>
          {!own && (viewerId ? (
            <button type="button" onClick={follow} disabled={pending} aria-pressed={following}
              className={`${pill} ${following ? 'bg-white/15 text-white/80 ring-1 ring-white/20 hover:bg-white/25' : 'bg-white text-zinc-900 hover:bg-white/90'}`}>
              {following ? <><Check className="h-3 w-3" /> Đang theo dõi</> : <><Plus className="h-3 w-3" /> Theo dõi</>}
            </button>
          ) : (
            <Link href="/login" className={`${pill} bg-white text-zinc-900 hover:bg-white/90`}><Plus className="h-3 w-3" /> Theo dõi</Link>
          ))}
        </div>
        <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11px] text-white/65">
          {[s.author.username && `@${s.author.username}`, s.topic?.label].filter(Boolean).map(t => (
            <React.Fragment key={t as string}><span className="truncate">{t}</span><span aria-hidden className="text-white/35">·</span></React.Fragment>
          ))}
          <span className="inline-flex shrink-0 items-center gap-0.5"><Eye className="h-3 w-3" /> {s.viewCount.toLocaleString('vi-VN')}</span>
        </div>
      </div>
    </div>
  );
}

/** Mute, share and (for a YouTube short) its page on YouTube: round buttons over the video, on phones. */
function Actions({ s, muted, onMute, onShare }: { s: FeedShort; muted: boolean; onMute: () => void; onShare: () => void }) {
  const icon = 'h-[18px] w-[18px]';
  return (
    <>
      <RoundButton label={muted ? 'Bật tiếng (M)' : 'Tắt tiếng (M)'} onClick={onMute}>
        {muted ? <VolumeX className={icon} /> : <Volume2 className={icon} />}
      </RoundButton>
      <RoundButton label="Chia sẻ" onClick={onShare}><Share2 className={icon} /></RoundButton>
      {s.youtubeId && (
        <a href={youTubeShortUrl(s.youtubeId)} target="_blank" rel="noopener noreferrer" title="Xem trên YouTube" aria-label="Xem trên YouTube" className={ROUND}>
          <Youtube className={icon} />
        </a>
      )}
    </>
  );
}

const ROUND = 'grid h-10 w-10 place-items-center rounded-full bg-black/30 text-white ring-1 ring-white/10 backdrop-blur-md transition-colors hover:bg-black/50';

function RoundButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" title={label} aria-label={label} onClick={onClick} className={ROUND}>
      {children}
    </button>
  );
}
