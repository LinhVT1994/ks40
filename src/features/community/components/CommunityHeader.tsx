'use client';

import { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { CircleHelp, ImagePlus, PenLine, Vote } from 'lucide-react';
import Avatar from '@/components/shared/Avatar';
import { COMPOSE_EVENT, WEB_POSTING, type ComposeDetail } from '../lib/ui';
import type { CommunityPulse } from '../server/community';
import { useCommunityLinks } from './CommunityHost';

/*
 * The top of Cộng đồng, like the head of the Topics page: today's date, a greeting and the tagline (ask, and work as a
 * team, with AI), then the box that opens the composer to ask a question (sharing a post or a picture is one click
 * aside), then who is active and how the questions fare. The composer's dialog itself lives in the feed's list
 * (FeedComposer, bare), which this box opens by an event.
 */


const num = (n: number) => n.toLocaleString('vi-VN');
const noop = () => () => {};
const todayLabel = () => new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

export default function CommunityHeader({ pulse, name, signedIn }: { pulse: CommunityPulse; name?: string | null; signedIn: boolean }) {
  const { m, login } = useCommunityLinks();
  const compose = (detail?: ComposeDetail) => window.dispatchEvent(new CustomEvent(COMPOSE_EVENT, { detail }));
  // Only on the feed itself: a channel, a post, the members page, a search or a hashtag has its own header.
  const params = useSearchParams();
  const atFeed = ((usePathname() ?? '/').replace(/^\/community(?=\/|$)/, '') || '/') === '/' && !params.get('q') && !params.get('tag');
  // Today in the reader's own time zone: known only in the browser, empty on the server.
  const today = useSyncExternalStore(noop, todayLabel, () => '');



  const stats = [
    { value: pulse.members, label: 'thành viên' },
    { value: pulse.questions, label: 'câu hỏi trong 30 ngày' },
    ...(pulse.questions ? [{ value: pulse.solved, label: 'đã có lời giải' }] : []),
  ];

  if (!atFeed) return <div className="h-6" />;
  return (
    <section className="ui-welcome !pb-6 !pt-6 [&_h1]:!text-[clamp(2rem,4.5vw,3.25rem)]">
      <p className="ui-welcome-hello">{today || ' '}</p>
      <h1>{name ? `Xin chào, ${name}.` : <>Cộng đồng<span className="text-primary">.</span></>}</h1>
      <p className="ui-dek">Hỏi đáp và làm việc nhóm, cùng AI của bạn.</p>

      {WEB_POSTING && (signedIn ? (
        <div className="ui-shop-search mt-6 !w-[min(100%,38rem)] !border-ink/20 !shadow-[0_10px_28px_-14px_rgb(15_23_42/0.35)] hover:!border-primary/40 dark:!border-white/25 !pr-1.5">
          <CircleHelp className="pointer-events-none h-4 w-4 shrink-0 text-amber-500" />
          <button type="button" onClick={() => compose({ question: true })} aria-haspopup="dialog"
            className="h-full min-w-0 flex-1 truncate text-left text-[15px] text-muted transition hover:text-ink">Bạn đang vướng gì? Đặt câu hỏi…</button>
          <button type="button" onClick={() => compose()} title="Chia sẻ một bài (không phải câu hỏi)"
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-ink/70 transition hover:bg-primary/10 hover:text-primary">
            <PenLine className="h-4 w-4 text-primary" /><span className="hidden sm:inline">Chia sẻ</span>
          </button>
          <button type="button" onClick={() => compose({ poll: true })} title="Tạo bình chọn"
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-ink/70 transition hover:bg-primary/10 hover:text-primary">
            <Vote className="h-4 w-4 text-primary" /><span className="hidden sm:inline">Bình chọn</span>
          </button>
          <button type="button" onClick={() => compose({ photo: true })} title="Đăng ảnh"
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-ink/70 transition hover:bg-emerald-500/10 hover:text-emerald-600">
            <ImagePlus className="h-4 w-4 text-emerald-500" /><span className="hidden sm:inline">Ảnh</span>
          </button>
        </div>
      ) : (
        <a href={login('/community')} className="ui-shop-search mt-6 !w-[min(100%,38rem)] !border-ink/20 !shadow-[0_10px_28px_-14px_rgb(15_23_42/0.35)] hover:!border-primary/40 dark:!border-white/25 text-[15px] text-muted transition hover:text-ink">
          <CircleHelp className="h-4 w-4 shrink-0 text-amber-500" />Đăng nhập để đặt câu hỏi…
        </a>
      ))}

      <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-3">
        <div className="flex flex-wrap items-center justify-center gap-2.5 text-[13px]">
          {pulse.active.length > 0 && (
            <span className="flex -space-x-2">
              {pulse.active.map(u => (
                <Link key={u.id} href={m(`/@${u.username ?? u.id}`)} title={`${u.name} · ${u.posts} bài tuần này`}
                  className="rounded-full ring-2 ring-white transition hover:z-10 hover:-translate-y-0.5 dark:ring-slate-900">
                  <Avatar src={u.image} name={u.name} size={28} />
                </Link>
              ))}
            </span>
          )}
          <dl className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {stats.map((s, i) => (
              <div key={s.label} className="flex items-baseline gap-1.5">
                {i > 0 && <span aria-hidden className="mr-1.5 text-muted/50">·</span>}
                <dt className="sr-only">{s.label}</dt>
                <dd className="font-semibold tabular-nums text-ink">{num(s.value)}</dd>
                <span className="text-muted">{s.label}</span>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}
