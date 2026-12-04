'use client';

import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Eye, TrendingUp, UserCheck, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import Avatar from '@/components/shared/Avatar';
import { cn } from '@/lib/utils';
import type { ArticleCard } from '@/features/articles/actions/article';
import type { TrendingAuthor } from '@/features/member/server/trending';
import { toggleFollowAction } from '@/features/member/actions/follow';
import { GlanceTrigger } from './GlancePreview';

const COUNT = 5;

const compact = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M` : n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(n);

/** Most-read articles, from followed topics first and topped up from the discovery pool. */
function pickTrending(articles: ArticleCard[], discovery: ArticleCard[], topicIds: string[]) {
  const list = articles.filter(a => topicIds.includes(a.topic.id));
  const seen = new Set(list.map(a => a.id));
  for (const a of [...discovery].sort((x, y) => y.viewCount - x.viewCount)) {
    if (list.length >= COUNT) break;
    if (!seen.has(a.id)) { list.push(a); seen.add(a.id); }
  }
  return list.sort((x, y) => y.viewCount - x.viewCount).slice(0, COUNT);
}

const Rank = ({ n }: { n: number }) => (
  <span className={cn('w-5 shrink-0 text-center text-[1.25rem] font-semibold leading-none tabular-nums tracking-tight',
    n <= 3 ? 'text-[var(--color-primary)]' : 'text-zinc-300 dark:text-white/25')}>{n}</span>
);

/** "Thịnh hành": trending articles and writers, in one glass card (feed sidebar and, below xl, under the feed). */
export default function TrendingPanel({ articles, discoveryArticles, topicIds, authors = [], currentUserId }: {
  articles: ArticleCard[];
  discoveryArticles: ArticleCard[];
  topicIds: string[];
  authors?: TrendingAuthor[];
  currentUserId?: string;
}) {
  const [tab, setTab] = useState<'articles' | 'authors'>('articles');
  const trending = useMemo(() => pickTrending(articles, discoveryArticles, topicIds), [articles, discoveryArticles, topicIds]);
  if (trending.length === 0 && authors.length === 0) return null;
  const showAuthors = tab === 'authors' && authors.length > 0;

  return (
    <section className="ui-glass rounded-[1.75rem] p-2" aria-labelledby="trending-title">
      <div className="flex flex-col gap-3 px-2 pb-1.5 pt-2.5">
        <h3 id="trending-title" className="flex items-center gap-2 px-1 font-display text-[17px] font-semibold tracking-tight text-zinc-900 dark:text-white">
          <TrendingUp className="h-4 w-4 text-[var(--color-primary)]" /> Thịnh hành
        </h3>
        {authors.length > 0 && (
          <div role="tablist" aria-label="Thịnh hành" className="ui-segmented ui-segmented-sm ui-segmented-fill">
            <button type="button" role="tab" aria-selected={!showAuthors} onClick={() => setTab('articles')}>Bài viết</button>
            <button type="button" role="tab" aria-selected={showAuthors} onClick={() => setTab('authors')}>Tác giả</button>
          </div>
        )}
      </div>

      <ol className="flex flex-col">
        {showAuthors
          ? authors.map((a, i) => <AuthorRow key={a.id} author={a} rank={i + 1} isSelf={a.id === currentUserId} signedIn={!!currentUserId} />)
          : trending.map((a, i) => <ArticleRow key={a.id} article={a} rank={i + 1} />)}
      </ol>
    </section>
  );
}

function ArticleRow({ article, rank }: { article: ArticleCard; rank: number }) {
  const profile = `/@${article.author.username || article.author.id}`;
  return (
    <li className="ui-trend-row">
      <GlanceTrigger article={article} className="group relative flex items-center gap-3 rounded-2xl px-3 py-3 transition-colors hover:bg-black/[0.035] dark:hover:bg-white/[0.05]">
        <Link href={`/article/${article.slug}`} className="absolute inset-0 z-10 rounded-2xl" aria-label={article.title} />
        <Rank n={rank} />
        <div className="min-w-0 flex-1">
          <h4 className="line-clamp-2 text-[0.9375rem] font-semibold leading-snug tracking-tight text-zinc-900 transition-colors group-hover:text-[var(--color-primary)] dark:text-white">
            {article.title}
          </h4>
          <div className="mt-1.5 flex min-w-0 items-center gap-1.5 text-[0.8125rem] text-muted">
            <Link href={profile} className="relative z-20 flex min-w-0 items-center gap-1.5 hover:text-zinc-900 dark:hover:text-white">
              <Avatar src={article.author.image} name={article.author.name} size={18} className="border-0" />
              <span className="truncate">{article.author.name}</span>
            </Link>
            <span aria-hidden className="opacity-50">·</span>
            <span className="flex shrink-0 items-center gap-1 tabular-nums"><Eye className="h-3.5 w-3.5" aria-hidden />{compact(article.viewCount)}</span>
          </div>
        </div>
        {article.thumbnail && (
          <div className="h-14 w-14 shrink-0 rounded-xl bg-cover bg-center shadow-[inset_0_0_0_1px_rgb(0_0_0/0.06)]"
            style={{ backgroundImage: `url('${article.thumbnail}')`, backgroundPosition: article.thumbnailPosition ?? '50% 50%' }} />
        )}
      </GlanceTrigger>
    </li>
  );
}

function AuthorRow({ author, rank, isSelf, signedIn }: { author: TrendingAuthor; rank: number; isSelf: boolean; signedIn: boolean }) {
  const [following, setFollowing] = useState(author.isFollowing);
  const [followers, setFollowers] = useState(author.followers);
  const [pending, start] = useTransition();
  const router = useRouter();
  const pathname = usePathname();
  const profile = `/@${author.username || author.id}`;

  const toggle = () => {
    if (!signedIn) { router.push(`/login?callbackUrl=${encodeURIComponent(pathname)}`); return; }
    start(async () => {
      const res = await toggleFollowAction(author.id);
      if (!res.success) { toast.error('Không thể theo dõi lúc này'); return; }
      setFollowing(res.isFollowing); setFollowers(res.followerCount);
    });
  };

  return (
    <li className="ui-trend-row">
      <div className="group relative flex items-center gap-3 rounded-2xl px-3 py-2.5 transition-colors hover:bg-black/[0.035] dark:hover:bg-white/[0.05]">
        <Link href={profile} className="absolute inset-0 z-10 rounded-2xl" aria-label={author.name} />
        <Rank n={rank} />
        <Avatar src={author.image} name={author.name} size={40} className="border-0" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.9375rem] font-semibold tracking-tight text-zinc-900 transition-colors group-hover:text-[var(--color-primary)] dark:text-white">{author.name}</p>
          <p className="truncate text-[0.8125rem] text-muted tabular-nums">
            {compact(followers)} người theo dõi
          </p>
        </div>
        {!isSelf && (
          <button type="button" onClick={toggle} disabled={pending} aria-pressed={following}
            aria-label={following ? `Bỏ theo dõi ${author.name}` : `Theo dõi ${author.name}`} title={following ? 'Đang theo dõi' : 'Theo dõi'}
            className={cn('relative z-20 flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-60',
              following
                ? 'bg-black/[0.05] text-zinc-500 hover:bg-black/[0.08] dark:bg-white/10 dark:text-slate-300'
                : 'bg-[var(--color-brand)] text-white shadow-[0_4px_12px_-6px_rgb(0_113_227/0.7)] hover:brightness-110')}>
            {following ? <UserCheck className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
          </button>
        )}
      </div>
    </li>
  );
}
