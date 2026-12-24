'use client';

import React, { useState, useMemo, useRef, useTransition, useCallback, useEffect } from 'react';
import { Heart, MessageCircle, LayoutGrid, Clock, Eye, Loader2, Bookmark, ChevronRight, ArrowDown, Star, Lock, Tag, Filter, Calendar } from 'lucide-react';
import Link from 'next/link';
import Image from 'next/image';
import TagList from './TagList';
import TrendingPanel from './TrendingPanel';
import type { TrendingAuthor } from '@/features/member/server/trending';
import { GlanceTrigger } from './GlancePreview';
import type { ArticleCard } from '@/features/articles/actions/article';
import { getArticlesAction, getForYouArticlesAction } from '@/features/articles/actions/article';
import { toggleBookmarkAction, getBookmarksAction } from '@/features/articles/actions/bookmark';
import type { TopicItem } from '@/features/admin/actions/topic';
import ArticleListItem from '@/features/articles/components/ArticleListItem';
import { EmptyIllustration } from '@/components/shared/EmptyState';
import ShortsRail from '@/features/shorts/components/ShortsRail';
import type { RailShort } from '@/features/shorts/actions';

function formatViews(n: number) {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}


const LIMIT = 20;

/** Loads more in place; with an href it is a link to the next page, so crawlers and "open in new tab" work too. */
function MoreButton({ href, disabled, onClick, className, children }: { href?: string; disabled: boolean; onClick: () => void; className: string; children: React.ReactNode }) {
  if (!href) return <button type="button" disabled={disabled} onClick={onClick} className={className}>{children}</button>;
  return (
    <a href={href} aria-disabled={disabled} className={className}
      onClick={e => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        if (!disabled) onClick();
      }}>
      {children}
    </a>
  );
}

export default function FeatureCards({
  initialFollowedArticles,
  initialFollowedTotalPages,
  initialDiscoveryArticles,
  initialDiscoveryTotalPages,
  isLoggedIn,
  popularTags,
  topicIds,
  topics,
  activeTopicId,
  currentUserId,
  currentUsername,
  initialHistory,
  initialFeed = 'followed',
  excludeIds = [],
  trendingAuthors = [],
  shorts = [],
  hideShorts = false,
  initialDiscoveryPage = 1,
  pagePath,
}: {
  initialFollowedArticles: ArticleCard[];
  initialFollowedTotalPages: number;
  initialDiscoveryArticles: ArticleCard[];
  initialDiscoveryTotalPages: number;
  isLoggedIn: boolean;
  popularTags: { id: string; name: string; slug: string; count: number }[];
  topicIds: string[];
  topics: TopicItem[];
  activeTopicId?: string;
  currentUserId?: string;
  currentUsername?: string;
  initialHistory?: any[];
  initialFeed?: 'followed' | 'discovery' | 'saved';
  /** Articles already shown in the "Nổi bật" strip above; left out of the browse feeds. */
  excludeIds?: string[];
  /** Writers for the "Thịnh hành → Tác giả" tab. */
  trendingAuthors?: TrendingAuthor[];
  /** The newest shorts, shown as a row inside the browse feed. */
  shorts?: RailShort[];
  /** Hide everything Shorts in this feed: the row and the Short badge on articles. */
  hideShorts?: boolean;
  /** The page `initialDiscoveryArticles` is, when the feed opens past the first. */
  initialDiscoveryPage?: number;
  /** Where "?page=N" opens page N of the browse feed: "load more" becomes a real link crawlers can follow. */
  pagePath?: string;
}) {
  const [activeFeed, setActiveFeed] = useState<'followed' | 'discovery' | 'saved'>(
    !isLoggedIn ? 'discovery' : initialFeed
  );
  const [activeTimeframe, setActiveTimeframe] = useState<'all' | 'today' | 'week' | 'month'>('all');
  const [isTimeframeOpen, setIsTimeframeOpen] = useState(false);
  const [isExpandedTopics, setIsExpandedTopics] = useState(false);
  const timeframeRef = useRef<HTMLDivElement>(null);

  const [followedArticles, setFollowedArticles] = useState(initialFollowedArticles);
  const [discoveryArticles, setDiscoveryArticles] = useState(initialDiscoveryArticles);
  const [savedArticles, setSavedArticles] = useState<ArticleCard[]>([]);
  
  const [followedPage, setFollowedPage] = useState(1);
  const [discoveryPage, setDiscoveryPage] = useState(initialDiscoveryPage);
  const [savedPage, setSavedPage] = useState(1);

  const [followedTotalPages, setFollowedTotalPages] = useState(initialFollowedTotalPages);
  const [discoveryTotalPages, setDiscoveryTotalPages] = useState(initialDiscoveryTotalPages);
  const [savedTotalPages, setSavedTotalPages] = useState(1);
  
  const [isPending, startTransition] = useTransition();
  const topRef = useRef<HTMLDivElement>(null);

  const excludeKey = excludeIds.join(',');
  const currentArticles = useMemo(() => {
    if (activeFeed === 'saved') return savedArticles;
    const list = activeFeed === 'followed' ? followedArticles : discoveryArticles;
    // Featured picks are skipped only in the unfiltered browse; a timeframe filter shows everything that matches.
    if (!excludeKey || activeTimeframe !== 'all') return list;
    const skip = new Set(excludeKey.split(','));
    return list.filter(a => !skip.has(a.id));
  }, [activeFeed, followedArticles, discoveryArticles, savedArticles, excludeKey, activeTimeframe]);

  const currentTotalPages = useMemo(() => {
    if (activeFeed === 'followed') return followedTotalPages;
    if (activeFeed === 'discovery') return discoveryTotalPages;
    return savedTotalPages;
  }, [activeFeed, followedTotalPages, discoveryTotalPages, savedTotalPages]);

  const currentPage = useMemo(() => {
    if (activeFeed === 'followed') return followedPage;
    if (activeFeed === 'discovery') return discoveryPage;
    return savedPage;
  }, [activeFeed, followedPage, discoveryPage, savedPage]);

  const hasMore = currentPage < currentTotalPages;
  const showShorts = !hideShorts && shorts.length > 0 && activeFeed !== 'saved' && activeTimeframe === 'all';

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (timeframeRef.current && !timeframeRef.current.contains(event.target as Node)) {
        setIsTimeframeOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const timeframeOptions = [
    { id: 'all', label: 'Tất cả thời gian' },
    { id: 'today', label: 'Hôm nay' },
    { id: 'week', label: 'Tuần này' },
    { id: 'month', label: 'Tháng này' },
  ] as const;

  const activeTimeframeLabel = timeframeOptions.find(o => o.id === activeTimeframe)?.label || 'Tất cả';

  // Refined re-fetching logic
  const refreshFeed = useCallback((feed: 'followed' | 'discovery' | 'saved', timeframe: any) => {
    setIsTimeframeOpen(false);
    startTransition(async () => {
      let action: any = getArticlesAction;
      if (feed === 'followed') action = getForYouArticlesAction;
      else if (feed === 'saved') action = getBookmarksAction;

      const { articles, totalPages } = await action({
        limit: LIMIT,
        page: 1,
        timeframe: timeframe,
      });

      if (feed === 'followed') {
        setFollowedArticles(articles);
        setFollowedPage(1);
        setFollowedTotalPages(totalPages);
      } else if (feed === 'discovery') {
        setDiscoveryArticles(articles);
        setDiscoveryPage(1);
        setDiscoveryTotalPages(totalPages);
      } else {
        setSavedArticles(articles);
        setSavedPage(1);
        setSavedTotalPages(totalPages);
      }
    });
  }, [topicIds]);

  const handleTimeframeChange = (tf: any) => {
    if (tf === activeTimeframe) {
      setIsTimeframeOpen(false);
      return;
    }
    setActiveTimeframe(tf);
    refreshFeed(activeFeed, tf);
  };

  const handleFeedChange = (feed: 'followed' | 'discovery' | 'saved') => {
    if (feed === activeFeed) return;
    setActiveFeed(feed);
    refreshFeed(feed, activeTimeframe);
  };

  // Bookmarking
  const [bookmarked, setBookmarked] = useState<Map<string, boolean>>(() => {
    const m = new Map<string, boolean>();
    [...initialFollowedArticles, ...initialDiscoveryArticles].forEach(a => { if (a.isBookmarked) m.set(a.id, true); });
    return m;
  });
  const [toast, setToast] = useState<{ msg: string; id: number } | null>(null);

  const handleBookmark = useCallback((e: React.MouseEvent, articleId: string) => {
    e.preventDefault();
    e.stopPropagation();
    const next = !bookmarked.get(articleId);
    setBookmarked(prev => new Map(prev).set(articleId, next));
    toggleBookmarkAction(articleId).catch(() => {
      setBookmarked(prev => new Map(prev).set(articleId, !next));
    });
    const id = Date.now();
    setToast({ msg: next ? 'Đã lưu bài viết' : 'Đã bỏ lưu', id });
    setTimeout(() => setToast(t => t?.id === id ? null : t), 2000);
  }, [bookmarked]);

  const handleLoadMore = useCallback(() => {
    if (currentPage >= currentTotalPages || isPending) return;

    startTransition(async () => {
      const nextPage = currentPage + 1;
      let action: any = getArticlesAction;
      if (activeFeed === 'followed') action = getForYouArticlesAction;
      else if (activeFeed === 'saved') action = getBookmarksAction;
      
      const { articles: more } = await action({
        limit: LIMIT,
        page: nextPage,
        timeframe: activeTimeframe,
      });

      if (activeFeed === 'followed') {
        setFollowedArticles(prev => [...prev, ...more]);
        setFollowedPage(nextPage);
      } else if (activeFeed === 'discovery') {
        setDiscoveryArticles(prev => [...prev, ...more]);
        setDiscoveryPage(nextPage);
      } else {
        setSavedArticles(prev => [...prev, ...more]);
        setSavedPage(nextPage);
      }
    });
  }, [currentPage, currentTotalPages, isPending, activeFeed, topicIds, activeTimeframe]);

  return (
    <section ref={topRef} className="mt-6 sm:mt-8 lg:mt-12 overflow-visible">
      <div className="flex flex-col lg:flex-row xl:grid xl:grid-cols-12 2xl:grid-cols-12 gap-10 items-stretch">
        
        {/* Sidebar Topics */}
        <aside className="lg:w-52 xl:col-span-2 2xl:col-span-2 shrink-0 relative">
          <div className="lg:sticky lg:top-[100px]">

            <div className="flex items-center gap-2 mb-3 lg:mb-4 px-2">
              <LayoutGrid className="w-4 h-4 text-primary" />
              <h3 className="font-display text-[17px] font-semibold tracking-tight text-zinc-900 dark:text-white">Chủ đề của bạn</h3>
            </div>

            {/* Mobile: wrap chips — giống phần Thẻ phổ biến bên dưới */}
            <nav className="lg:hidden pb-4">
              <div className="flex flex-wrap gap-2 px-1">
                {topics.length > 0 ? (isExpandedTopics ? topics : topics.slice(0, 10)).map(t => (
                  <Link
                    key={t.id}
                    href={`/topic/${t.slug}`}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-all flex items-center gap-1.5 ${
                      activeTopicId === t.id
                        ? 'bg-primary/10 text-primary border-primary/20'
                        : 'bg-zinc-100 dark:bg-white/5 border-zinc-300 dark:border-white/10 text-zinc-600 dark:text-slate-400 hover:border-primary/30 hover:text-primary hover:bg-primary/5'
                    }`}
                  >
                    <span>{t.label}</span>
                  </Link>
                )) : null}
                {topics.length > 10 && (
                  <button
                    onClick={() => setIsExpandedTopics(!isExpandedTopics)}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold bg-zinc-100 dark:bg-white/5 border border-zinc-300 dark:border-white/10 text-zinc-600 dark:text-slate-400 hover:border-primary/30 hover:text-primary transition-all shadow-sm active:scale-95"
                  >
                    {isExpandedTopics ? 'Thu gọn' : `+ ${topics.length - 10} chủ đề khác`}
                  </button>
                )}
                <Link
                  href="/topics"
                  className="px-3 py-1.5 rounded-xl text-xs font-medium border border-dashed border-zinc-300 dark:border-white/15 text-zinc-500 hover:text-primary hover:border-primary/40 transition-all"
                >
                  + Khám phá
                </Link>
              </div>
            </nav>

            {/* Desktop: vertical sidebar — unchanged */}
            <nav className="hidden lg:flex flex-col gap-1.5 pb-4 lg:pb-0 px-1">
              {topics.length > 0 ? (
                (isExpandedTopics ? topics : topics.slice(0, 10)).map(t => {
                  const isFollowed = topicIds.includes(t.id);
                  const isChild = !!t.parentId;
                  return (
                    <Link
                      key={t.id}
                      href={`/topic/${t.slug}`}
                      className={`px-3 py-2 rounded-lg text-sm transition-all text-left flex items-center justify-between border group/item ${
                        activeTopicId === t.id
                          ? 'bg-primary/10 text-primary border-primary/20 shadow-sm shadow-primary/5 font-bold'
                          : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/5 border-transparent font-medium'
                      }`}
                    >
                      <div className="flex items-center flex-wrap gap-1.5 flex-1 pr-2">
                        <span className="break-words leading-snug">{t.label}</span>
                      </div>
                      {activeTopicId === t.id && <ChevronRight className="w-4 h-4" />}
                    </Link>
                  );
                })
              ) : (
                <div className="px-3 py-4 rounded-xl border border-dashed border-zinc-300 dark:border-white/10 text-center">
                  <p className="text-[11px] font-medium text-zinc-500 leading-relaxed">
                    Bạn chưa theo dõi chủ đề nào. 
                  </p>
                </div>
              )}
              {topics.length > 10 && (
                <button
                  onClick={() => setIsExpandedTopics(!isExpandedTopics)}
                  className="mt-1 px-3 py-2 rounded-lg text-xs font-bold text-primary hover:bg-primary/5 transition-all flex items-center gap-2 group w-fit"
                >
                  {isExpandedTopics ? 'Thu gọn danh sách' : `+ ${topics.length - 10} chủ đề khác`}
                </button>
              )}
              <div className="pt-4 mt-2 border-t border-zinc-200 dark:border-white/5">
                <Link
                  href="/topics"
                  className="px-3 py-1.5 rounded-lg text-xs font-bold text-zinc-500 hover:text-primary hover:bg-primary/5 transition-all flex items-center justify-between group"
                >
                  Khám phá thêm
                  <LayoutGrid className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity" />
                </Link>
              </div>
            </nav>
          </div>
        </aside>

        {/* Main Feed Content */}
        <div className="flex-1 xl:col-span-7 2xl:col-span-7">
          {/* Feed Switcher Tabs & Dropdown */}
          <div className="flex items-center justify-between mb-10 border-b border-zinc-200 dark:border-white/5 relative">
            <div className="flex items-center gap-8">
              {(() => {
                const availableTabs = [
                  ...(isLoggedIn ? [{ id: 'followed', label: 'Theo dõi' }] : []),
                  { id: 'discovery', label: 'Khám phá' },
                  ...(isLoggedIn ? [{ id: 'saved', label: 'Đã lưu' }] : [])
                ];

                return availableTabs.map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => handleFeedChange(tab.id as any)}
                    className={`pb-4 text-[15px] font-semibold transition-all relative ${
                      activeFeed === tab.id 
                        ? 'text-primary' 
                        : 'text-zinc-500 hover:text-zinc-600 dark:hover:text-slate-300'
                    }`}
                  >
                    {tab.label}
                    {activeFeed === tab.id && (
                      <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-brand animate-in fade-in slide-in-from-bottom-1" />
                    )}
                  </button>
                ));
              })()}
            </div>

            {/* Timeframe Dropdown */}
            <div className="relative mb-4 flex items-center gap-3" ref={timeframeRef}>
               {activeTimeframe !== 'all' && (
                 <span className="text-[10px] font-bold uppercase tracking-wider text-primary animate-in fade-in slide-in-from-right-2">
                   {activeTimeframeLabel}
                 </span>
               )}
               <button
                onClick={() => setIsTimeframeOpen(!isTimeframeOpen)}
                className={`p-2 rounded-xl border transition-all ${
                  activeTimeframe !== 'all'
                    ? 'bg-primary/5 text-primary border-primary/20'
                    : 'text-zinc-500 border-transparent hover:bg-zinc-50 dark:hover:bg-white/5'
                }`}
               >
                 <Filter className="w-3.5 h-3.5" />
               </button>

               {/* Glassmorphism Dropdown Menu */}
               {isTimeframeOpen && (
                 <div className="absolute right-0 top-full mt-3 w-56 bg-white/80 dark:bg-slate-900/80 backdrop-blur-xl border border-zinc-200 dark:border-white/10 rounded-2xl shadow-2xl z-50 py-2.5 animate-in fade-in zoom-in-95 duration-200 ring-1 ring-black/5 dark:ring-white/5">
                    <div className="px-4 py-2 mb-1 border-b border-zinc-100 dark:border-white/5">
                      <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-zinc-400">Lọc theo thời gian</span>
                    </div>
                    {timeframeOptions.map(o => (
                      <button
                        key={o.id}
                        onClick={() => handleTimeframeChange(o.id)}
                        className={`w-full px-4 py-2.5 text-left text-[11px] font-bold uppercase tracking-wider transition-all flex items-center justify-between group/link ${
                          activeTimeframe === o.id ? 'text-primary' : 'text-zinc-500 dark:text-slate-400 hover:text-zinc-800 dark:hover:text-white hover:bg-zinc-50/50 dark:hover:bg-white/5'
                        }`}
                      >
                        {o.label}
                        {activeTimeframe === o.id && <div className="w-1 h-1 rounded-full bg-brand" />}
                      </button>
                    ))}
                 </div>
               )}
            </div>
          </div>

          <div className="flex flex-col">
            {currentArticles.length > 0 ? (
              currentArticles.map((article, i) => (
                <React.Fragment key={article.id}>
                  <ArticleListItem 
                    article={article}
                    isBookmarked={bookmarked.get(article.id)}
                    onBookmark={handleBookmark}
                    hideShort={hideShorts}
                  />
                  {/* The Shorts row, after a few articles (or after the last when there are fewer), in the browse feeds */}
                  {showShorts && i === Math.min(3, currentArticles.length - 1) && <ShortsRail shorts={shorts} />}
                </React.Fragment>
              ))
            ) : (
              <div className="py-24 flex flex-col items-center justify-center text-center px-6 animate-in fade-in duration-700">
                <EmptyIllustration art={activeFeed === 'followed' ? 'people' : 'articles'} className="mb-6 w-36" />
                <h3 className="text-base font-bold text-zinc-500 dark:text-slate-500 mb-2">
                  {activeTimeframe !== 'all' 
                    ? `Không có bài viết nào trong ${activeTimeframeLabel.toLowerCase()}` 
                    : activeFeed === 'followed' 
                      ? 'Bắt đầu cá nhân hóa Feed của bạn' 
                      : 'Không tìm thấy bài viết nào'}
                </h3>
                <p className="text-xs text-zinc-500/80 dark:text-slate-500/80 max-w-xs mb-8 leading-relaxed">
                  {activeTimeframe !== 'all'
                    ? 'Hãy thử chọn một mốc thời gian khác hoặc quay lại xem tất cả bài viết.'
                    : activeFeed === 'followed' 
                      ? 'Hãy theo dõi ít nhất một chủ đề yêu thích để chúng tôi gợi ý những nội dung chất lượng nhất dành riêng cho bạn.'
                      : 'Hiện tại chưa có bài viết nào trong danh sách này. Hãy quay lại sau nhé!'}
                </p>
                {activeFeed === 'followed' && activeTimeframe === 'all' && (
                  <Link 
                    href="/topics"
                    className="text-xs font-bold text-primary hover:underline underline-offset-4 decoration-primary/30 transition-all"
                  >
                    Khám phá chủ đề ngay
                  </Link>
                )}
              </div>
            )}

            {/* Load More Button */}
            {hasMore && (
              <div className="flex justify-center mt-12 pb-16 border-t border-zinc-200/50 dark:border-white/5 pt-8 font-display">
                <MoreButton
                  href={pagePath && activeFeed === 'discovery' && activeTimeframe === 'all' ? `${pagePath}?page=${currentPage + 1}` : undefined}
                  disabled={isPending}
                  onClick={handleLoadMore}
                  className="group relative flex items-center justify-center gap-2.5 px-6 py-2.5 bg-primary/5 dark:bg-white/5 text-primary dark:text-white rounded-full font-bold text-[13px] border border-primary/20 dark:border-white/10 hover:bg-brand hover:text-white hover:border-primary transition-all duration-500 active:scale-95 disabled:opacity-50 overflow-hidden shadow-sm hover:shadow-primary/30"
                >
                  {isPending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <div className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity" />
                      <span className="relative z-10">Xem thêm bài viết</span>
                      <ArrowDown className="relative z-10 w-3.5 h-3.5 group-hover:translate-y-1 transition-transform duration-300" />
                    </>
                  )}
                </MoreButton>
              </div>
            )}

            <div className="xl:hidden mt-4 pt-6 border-t border-zinc-200 dark:border-white/5 space-y-12">
              <TagList tags={popularTags} />
              <TrendingPanel articles={followedArticles} discoveryArticles={discoveryArticles} topicIds={topicIds} authors={trendingAuthors} currentUserId={currentUserId} />
              {isLoggedIn && initialHistory && initialHistory.length > 0 && (
                <RecentHistory history={initialHistory} currentUserId={currentUsername ?? currentUserId} />
              )}
            </div>
          </div>
        </div>

        <aside className="hidden xl:block xl:col-span-3 2xl:col-span-3 shrink-0 xl:border-l xl:border-zinc-200 dark:xl:border-white/5 xl:pl-4">
          <div className="xl:sticky xl:top-[100px] space-y-14">
            <TagList tags={popularTags} />
            <TrendingPanel articles={followedArticles} discoveryArticles={discoveryArticles} topicIds={topicIds} authors={trendingAuthors} currentUserId={currentUserId} />
            {isLoggedIn && initialHistory && initialHistory.length > 0 && (
              <RecentHistory history={initialHistory} currentUserId={currentUsername ?? currentUserId} />
            )}
          </div>
        </aside>
      </div>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-4 py-2.5 bg-zinc-800 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold rounded-2xl shadow-xl animate-in fade-in slide-in-from-bottom-2 duration-200">
          <Bookmark className="w-4 h-4 fill-current" />
          {toast.msg}
        </div>
      )}
    </section>
  );
}

function RecentHistory({ history, currentUserId }: { history: any[]; currentUserId?: string }) {
  const recent = history.slice(0, 3);
  
  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-primary" />
          <h3 className="font-display text-[17px] font-semibold tracking-tight text-zinc-900 dark:text-white">Lịch sử gần đây</h3>
        </div>
        <Link 
          href={`/@${currentUserId}?tab=history`}
          className="text-sm text-[color:var(--ui-link)] hover:underline"
        >
          Tất cả
        </Link>
      </div>
      <div className="flex flex-col gap-5">
        {recent.map((item) => (
          <Link key={item.article.id} href={`/article/${item.article.slug}`} className="group block -mx-2 px-2 py-2 rounded-xl transition-all duration-300 hover:bg-zinc-100/50 dark:hover:bg-white/[0.03]">
            <div className="flex gap-3">
              <div 
                className="w-12 h-12 shrink-0 rounded-lg bg-zinc-100 dark:bg-white/5 bg-cover bg-center overflow-hidden border border-zinc-200 dark:border-white/5 transition-transform duration-300 group-hover:scale-110"
                style={item.article.thumbnail ? { backgroundImage: `url('${item.article.thumbnail}')` } : undefined}
              />
              <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
                <h4 className="text-xs font-bold text-zinc-800 dark:text-white line-clamp-1 group-hover:text-primary transition-colors leading-snug">
                  {item.article.title}
                </h4>
                <div className="flex flex-col gap-1.5 mt-1.5">
                  <div className="w-full h-0.5 bg-zinc-100 dark:bg-white/5 rounded-full overflow-hidden">
                    <div className="h-full bg-brand rounded-full group-hover:bg-indigo-500 transition-colors duration-300" style={{ width: `${Math.round(item.progress * 100)}%` }} />
                  </div>
                  <span className="text-[9px] font-bold text-zinc-500 dark:text-slate-500 uppercase tracking-tighter group-hover:text-primary/70 transition-colors">
                    Đã đọc {Math.round(item.progress * 100)}%
                  </span>
                </div>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
