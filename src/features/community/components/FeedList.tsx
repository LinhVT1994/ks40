'use client';

import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { ArrowUp, Loader2, MessagesSquare } from 'lucide-react';
import Avatar from '@/components/shared/Avatar';
import { COMPOSE_EVENT, WEB_POSTING } from '../lib/ui';
import type { FeedPostView } from '../server/community';
import { loadPostsAction, newerPostsAction } from '../actions/community';
import FeedPostCard from './FeedPostCard';
import FeedComposer, { type SpaceOption } from './FeedComposer';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { PenLine } from 'lucide-react';

/** Where the composer would be, for someone signed out. */
function SignInCard() {
  const pathname = usePathname();
  return (
    <Link href={`/login?callbackUrl=${encodeURIComponent(pathname)}`}
      className="group flex items-center gap-3 rounded-3xl border border-line bg-white/80 p-4 transition hover:border-primary/30 sm:p-5 dark:bg-white/[0.03]">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><PenLine className="h-4 w-4" /></span>
      <span className="flex-1 rounded-full bg-ink/[0.04] px-4 py-2.5 text-[15px] text-muted dark:bg-white/[0.05]">Đăng nhập để chia sẻ với cộng đồng…</span>
    </Link>
  );
}

/** How often the feed looks for posts written since it was opened. */
const FRESH_EVERY_MS = 45_000;

/** Typing in a field: leave the keys alone. */
const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
};

/**
 * The composer and the posts under it, newest first. Like an app: older posts load as you reach the end; posts written
 * meanwhile wait behind a "N bài mới" button (checked every 45 s while the tab is open); j / k move between posts and
 * n opens the composer. A new post of one's own goes on top at once.
 */
export default function FeedList({ initial, more: initialMore, space, tag, mine, q, open, solved, toolbar, me, isAdmin, spaces, fixedSpace, canPost, heroComposer = false, emptyTitle, emptyHint }: {
  initial: FeedPostView[];
  more: boolean;
  /** The space's slug on its page; none on /community. */
  space?: string;
  /** Only posts with this hashtag (its slug). */
  tag?: string;
  /** Only the reader's own posts (/community/me). */
  mine?: boolean;
  /** Only posts whose text holds these words (the search). */
  q?: string;
  /** Only questions still waiting for an answer ("Cần lời giải"). */
  open?: boolean;
  /** Only questions whose asker chose an answer ("Đã có lời giải"). */
  solved?: boolean;
  /** Shown between the composer and the posts (the sort tabs). */
  toolbar?: React.ReactNode;
  me: { name: string | null; image: string | null } | null;
  isAdmin: boolean;
  spaces: SpaceOption[];
  fixedSpace?: SpaceOption;
  canPost: boolean;
  /** The feed itself: the box that opens the composer is at the top of the page (CommunityHeader), not in the list. */
  heroComposer?: boolean;
  emptyTitle: string;
  emptyHint: string;
}) {
  const [posts, setPosts] = useState(initial);
  const [more, setMore] = useState(initialMore);
  const [pending, start] = useTransition();

  const [fresh, setFresh] = useState<FeedPostView[]>([]);
  const topRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const loadMore = useCallback(() => start(async () => {
    const r = await loadPostsAction({ space, tag, mine, q, open, solved, before: posts.at(-1)?.id });
    setPosts(p => [...p, ...r.posts.filter(n => !p.some(o => o.id === n.id))]);
    setMore(r.more);
  }), [space, tag, mine, q, open, solved, posts]);

  // Reaching the end loads the next page by itself (the button stays, for keyboards and slow pages).
  useEffect(() => {
    const el = endRef.current;
    if (!el || !more) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting && !pending) loadMore(); }, { rootMargin: '600px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [more, pending, loadMore]);

  // Posts written since: not pushed into the list under the reader's eyes, but counted on a button.
  const newest = posts[0]?.id;
  useEffect(() => {
    if (!newest) return;
    let alive = true;
    const check = async () => {
      if (document.visibilityState !== 'visible') return;
      const r = await newerPostsAction({ space, tag, mine, q, open, solved, afterId: newest });
      if (alive) setFresh(r.posts);
    };
    const t = window.setInterval(check, FRESH_EVERY_MS);
    document.addEventListener('visibilitychange', check);
    return () => { alive = false; window.clearInterval(t); document.removeEventListener('visibilitychange', check); };
  }, [newest, space, tag, mine, q, open, solved]);

  const showFresh = () => {
    setPosts(p => [...fresh.filter(n => !p.some(o => o.id === n.id)), ...p]);
    setFresh([]);
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // j / k: the next or previous post to the top of the view; n: write a post.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      if (e.key === 'n' && WEB_POSTING && me && canPost) { e.preventDefault(); window.dispatchEvent(new Event(COMPOSE_EVENT)); return; }
      if (e.key !== 'j' && e.key !== 'k') return;
      const cards = [...document.querySelectorAll<HTMLElement>('[data-feed-post]')];
      if (!cards.length) return;
      e.preventDefault();
      const line = 100; // just under the top bar
      const tops = cards.map(c => c.getBoundingClientRect().top);
      // From the post chosen last (still scrolling there, perhaps), else from where the page is.
      const chosen = cards.indexOf(document.activeElement as HTMLElement);
      const next = chosen !== -1 ? Math.min(cards.length - 1, Math.max(0, chosen + (e.key === 'j' ? 1 : -1)))
        : e.key === 'j'
        ? tops.findIndex(t => t > line + 8)
        : tops.findLastIndex(t => t < line - 8);
      if (next === -1) return;
      cards[next]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      cards[next]?.focus({ preventScroll: true });
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [me, canPost]);

  return (
    <div className="space-y-4">
      {/* An anchor to scroll back to: no box, and no gap of its own (space-y would push the column down). */}
      <div ref={topRef} className="!m-0 h-0 scroll-mt-24" />
      {fresh.length > 0 && (
        // Over the list, under the top bar, until it is read.
        <div className="pointer-events-none sticky top-3 z-30 -mb-2 flex justify-center">
          <button type="button" onClick={showFresh}
            className="community-pop pointer-events-auto inline-flex items-center gap-2 rounded-full bg-primary py-1.5 pl-1.5 pr-4 text-[13.5px] font-semibold text-white shadow-[0_12px_30px_-10px] shadow-primary/70 ring-1 ring-white/20 transition hover:bg-primary/90 active:scale-95">
            <span className="flex -space-x-1.5">
              {[...new Map(fresh.map(p => [p.author.id, p.author])).values()].slice(0, 3).map(a => (
                <span key={a.id} className="rounded-full ring-2 ring-primary"><Avatar src={a.image} name={a.name} size={22} /></span>
              ))}
            </span>
            <ArrowUp className="h-3.5 w-3.5" />{fresh.length >= 20 ? '20+' : fresh.length} bài mới
          </button>
        </div>
      )}
      {!me && !tag && !q && !heroComposer && <SignInCard />}
      {WEB_POSTING && me && canPost && <FeedComposer me={me} spaces={spaces} fixedSpace={fixedSpace} bare={heroComposer} onPosted={p => setPosts(list => [p, ...list])} />}
      {toolbar}

      {posts.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-line bg-white/40 px-6 py-16 text-center dark:bg-white/[0.02]">
          <MessagesSquare className="mx-auto h-10 w-10 text-muted/60" />
          <p className="mt-3 font-semibold text-ink">{emptyTitle}</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted">{emptyHint}</p>
        </div>
      ) : (
        posts.map(p => (
          <div key={p.id} data-feed-post tabIndex={-1} className="scroll-mt-24 rounded-3xl outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
            <FeedPostCard post={p} signedIn={!!me} isAdmin={isAdmin} showSpace={!space}
              onRemoved={id => setPosts(list => list.filter(x => x.id !== id))} />
          </div>
        ))
      )}

      {more && (
        <div ref={endRef} className="flex justify-center pt-2">
          <button type="button" onClick={loadMore} disabled={pending} className="ui-pill ui-pill-glass inline-flex items-center gap-2">
            {pending && <Loader2 className="h-4 w-4 animate-spin" />}Xem thêm
          </button>
        </div>
      )}
    </div>
  );
}
