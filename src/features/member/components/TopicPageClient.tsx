'use client';

import React, { useState, useTransition, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Heart, Clock, Bookmark, ChevronRight, Loader2, Lock, Star, ArrowDown, UserPlus } from 'lucide-react';
import FollowPill from './FollowPill';
import { GlanceTrigger } from './GlancePreview';

import type { ArticleCard } from '@/features/articles/actions/article';
import { getArticlesAction } from '@/features/articles/actions/article';
import { toggleBookmarkAction } from '@/features/articles/actions/bookmark';
import { toggleTopicFollowAction } from '@/features/admin/actions/topic';
import type { TopicItem } from '@/features/admin/actions/topic';
import EmptyState from '@/components/shared/EmptyState';

const BADGE_LABELS: Record<string, string> = {
  HOT:      'Hot',
  NEW:      'New',
  TRENDING: 'Trending',
  FEATURED: 'Featured',
};

function formatCount(n: number) {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

interface TopicPageProps {
  topic: TopicItem;
  parentTopic: TopicItem | null;
  children: TopicItem[];
  childCounts: Record<string, number>;
  isParent: boolean;
  currentSlug: string;
  initialArticles: ArticleCard[];
  totalPages: number;
  totalArticles: number;
  isLoggedIn: boolean;
  initialFollowing: boolean;
  followerCount: number;
  followTopicId: string;
}

export default function TopicPageClient({
  topic, parentTopic, children, childCounts, isParent, currentSlug,
  initialArticles, totalPages, totalArticles,
  isLoggedIn, initialFollowing, followerCount: initFollowerCount, followTopicId,
}: TopicPageProps) {
  const [articles, setArticles] = useState(initialArticles);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(1 < totalPages);
  const [isPending, startTransition] = useTransition();

  const [following, setFollowing] = useState(initialFollowing);
  const [followers, setFollowers] = useState(initFollowerCount);
  const [followPending, startFollowTransition] = useTransition();

  const [bookmarked, setBookmarked] = useState<Map<string, boolean>>(() => {
    const m = new Map<string, boolean>();
    initialArticles.forEach(a => { if (a.isBookmarked) m.set(a.id, true); });
    return m;
  });

  const handleFollow = () => {
    if (!isLoggedIn) return;
    const prev = following;
    setFollowing(!prev);
    setFollowers(f => f + (!prev ? 1 : -1));
    startFollowTransition(async () => {
      try {
        await toggleTopicFollowAction(followTopicId);
      } catch {
        setFollowing(prev);
        setFollowers(f => f + (prev ? 1 : -1));
      }
    });
  };

  const handleBookmark = useCallback((e: React.MouseEvent, articleId: string) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isLoggedIn) return;
    const next = !bookmarked.get(articleId);
    setBookmarked(prev => new Map(prev).set(articleId, next));
    toggleBookmarkAction(articleId).catch(() => {
      setBookmarked(prev => new Map(prev).set(articleId, !next));
    });
  }, [bookmarked, isLoggedIn]);

  const loadMore = () => {
    startTransition(async () => {
      const nextPage = page + 1;
      const { articles: more, totalPages: tp } = await getArticlesAction({
        topicId: topic.id,
        page: nextPage,
        limit: 20,
      });
      setArticles(prev => [...prev, ...more]);
      setPage(nextPage);
      setHasMore(nextPage < tp);
    });
  };

  const color = parentTopic?.color ?? topic.color ?? '#3b82f6';
  const allSlug = parentTopic?.slug ?? topic.slug;
  const hue = (key: string) => { let h = 0; for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0; return h % 6; };

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 pb-16 md:px-8 animate-in fade-in duration-500">
      {/* Breadcrumb (h-5 + mb-3 = 2rem) plus pt-16 adds up to the header's 6rem top padding (phones: 3.5rem with pt-6),
          so the title sits where it does on /authors. */}
      <header className="ui-shop-head !pt-6 sm:!pt-16">
        <nav aria-label="Đường dẫn" className="mb-3 flex h-5 items-center gap-1 text-sm leading-5 text-muted">
          <Link href="/topics" className="transition-colors hover:text-ink">Chủ đề</Link>
          {!isParent && parentTopic && (
            <><ChevronRight className="h-3.5 w-3.5" /><Link href={`/topic/${parentTopic.slug}`} className="transition-colors hover:text-ink">{parentTopic.label}</Link></>
          )}
        </nav>
        <h1>{topic.label}<span style={{ color }}>.</span></h1>
        <p>Bài viết và hướng dẫn về {topic.label} từ cộng đồng Lenote.</p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-x-4 gap-y-3 text-[15px] text-muted">
          <span><strong className="font-semibold text-ink">{formatCount(totalArticles)}</strong> bài viết</span>
          <span><strong className="font-semibold text-ink">{formatCount(followers)}</strong> người theo dõi</span>
          {isLoggedIn
            ? <FollowPill following={following} pending={followPending} onClick={handleFollow} />
            : <Link href="/login" className="ui-follow" data-following="false"><span className="ui-follow-main"><UserPlus /> Theo dõi</span></Link>}
        </div>
      </header>

      {children.length > 0 && (
        <div className="ui-shop-filters">
          <nav className="ui-segmented" aria-label="Chủ đề con">
            <Link href={`/topic/${allSlug}`} aria-current={isParent ? 'page' : undefined}>Tất cả</Link>
            {children.map(child => {
              const count = childCounts[child.id] ?? 0;
              return (
                <Link key={child.id} href={`/topic/${child.slug}`} aria-current={child.slug === currentSlug ? 'page' : undefined}>
                  {child.label}{count > 0 && <span className="tabular-nums text-muted">{count}</span>}
                </Link>
              );
            })}
          </nav>
        </div>
      )}

      {articles.length === 0 ? (
        <EmptyState className="mt-10" art="articles" title="Chủ đề này chưa có bài viết" description="Nội dung đang được chuẩn bị. Theo dõi chủ đề để được báo khi có bài mới." />
      ) : (
        <>
          <p className="mt-16 mb-6 text-sm text-muted">{totalArticles} bài viết</p>
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {articles.map(article => {
              const saved = !!bookmarked.get(article.id);
              const src = article.cover || article.thumbnail;
              return (
                <li key={article.id}>
                  <GlanceTrigger article={article} className="h-full">
                    <article className="ui-glass-card group flex h-full flex-col rounded-3xl">
                      <Link href={`/article/${article.slug}`} className="absolute inset-0 z-[1] rounded-[inherit]" aria-label={article.title} />
                      <div className="relative aspect-[16/9] overflow-hidden">
                        {src ? (
                          <Image src={src} alt="" fill unoptimized sizes="(max-width: 640px) 100vw, 380px"
                            className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                            style={{ objectPosition: (article.cover ? article.coverPosition : article.thumbnailPosition) ?? '50% 50%' }} />
                        ) : (
                          <div className="ui-thumb-fallback" data-hue={hue(article.topic?.slug ?? topic.slug)}><span>{article.topic?.label ?? topic.label}</span></div>
                        )}
                        {article.badges[0] && (
                          <span className="absolute left-3 top-3 rounded-full px-2 py-0.5 text-[11px] font-semibold text-white shadow-sm" style={{ backgroundColor: color }}>
                            {BADGE_LABELS[article.badges[0]] ?? article.badges[0]}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-1 flex-col p-5">
                        {(article.audience === 'PREMIUM' || article.audience === 'MEMBERS') && (
                          <p className="mb-1.5 inline-flex items-center gap-1 text-xs font-medium text-amber-600 dark:text-amber-400">
                            {article.audience === 'PREMIUM' ? <><Star className="h-3 w-3 fill-current" /> Premium</> : <><Lock className="h-3 w-3" /> Thành viên</>}
                          </p>
                        )}
                        <h2 className="text-[17px] font-semibold leading-snug tracking-tight text-ink line-clamp-2 transition-colors group-hover:text-primary">{article.title}</h2>
                        {article.summary && <p className="mt-2 text-[15px] leading-snug text-muted line-clamp-2">{article.summary}</p>}
                        <div className="mt-auto flex items-center gap-3 pt-4 text-[13px] text-muted">
                          <Link href={`/@${article.author.username || article.author.id}`} className="relative z-[2] min-w-0 truncate font-medium text-ink/80 transition-colors hover:text-primary">
                            {article.author.name}
                          </Link>
                          <span className="inline-flex shrink-0 items-center gap-1"><Clock className="h-3.5 w-3.5" />{article.readTime} phút</span>
                          <span className="inline-flex shrink-0 items-center gap-1"><Heart className="h-3.5 w-3.5" />{formatCount(article._count.likes)}</span>
                          {isLoggedIn && (
                            <button type="button" onClick={e => handleBookmark(e, article.id)} aria-pressed={saved}
                              title={saved ? 'Bỏ lưu' : 'Lưu bài viết'}
                              className={`relative z-[2] ml-auto shrink-0 rounded-full p-1.5 transition-colors ${saved ? 'text-primary' : 'text-muted hover:text-primary'}`}>
                              <Bookmark className={`h-4 w-4 ${saved ? 'fill-current' : ''}`} />
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  </GlanceTrigger>
                </li>
              );
            })}
          </ul>

          {hasMore && (
            <div className="mt-10 flex justify-center">
              <button type="button" disabled={isPending} onClick={loadMore} className="ui-pill ui-pill-glass">
                {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <>Xem thêm <ArrowDown className="h-4 w-4" /></>}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
