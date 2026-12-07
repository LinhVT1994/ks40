'use client';

import Image from 'next/image';
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  Heart, Eye, Clock, Calendar, FileText, Star,
  Bookmark, History, PenLine, Trash2, Settings,
  AlertCircle, BarChart3, Pin, PinOff, UserCheck, UserMinus, Store, Plus, Globe, Facebook, Instagram, Twitter, Linkedin, Github, Youtube, Music,
  MessageSquareText, Sparkles,
} from 'lucide-react';
import { deleteMemberArticleAction, togglePinArticleAction } from '@/features/member/actions/write';
import type { ProfileArticleSort } from '@/features/member/actions/profile';
import type { TopicItem } from '@/features/admin/actions/topic';
import ProfileArticleCard from '@/features/member/components/ProfileArticleCard';
import { cn } from '@/lib/utils';
import { GlanceTrigger } from '@/features/member/components/GlancePreview';
import MyProductList from '@/features/shop/components/MyProductList';
import type { MyProduct } from '@/features/shop/actions/products';
import EmptyState from '@/components/shared/EmptyState';
import MemberReviews from '@/features/member/components/MemberReviews';
import type { MemberReviewSummary } from '@/features/member/server/reviews';
import ProfileContributions from '@/features/member/components/ProfileContributions';
import type { ContributedTerm } from '@/features/member/server/contributions';
import type { PromptRow } from '@/features/tools/prompts/actions/manage';

/* ── Shared helpers ─────────────────────────────────────────── */
type TopicBadge = { label: string; color: string | null };
function fmtViews(n: number) {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}

function countWords(str: string) {
  return str ? str.trim().split(/\s+/).length : 0;
}

function timeAgo(date: Date) {
  const now = new Date();
  const diff = now.getTime() - new Date(date).getTime();
  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(mins / 60);
  const days = Math.floor(hours / 24);

  if (mins < 1) return 'Vừa xong';
  if (mins < 60) return `${mins} phút trước`;
  if (hours < 24) return `${hours} giờ trước`;
  if (days < 7) return `${days} ngày trước`;
  return new Date(date).toLocaleDateString('vi-VN');
}

/* ── Types ──────────────────────────────────────────────────── */
type Article = {
  id: string; title: string; slug: string; summary: string | null;
  thumbnail: string | null; thumbnailPosition: string | null;
  topic: TopicBadge; readTime: number; viewCount: number; publishedAt: Date | null; pinnedAt?: Date | null;
  _count: { likes: number; comments: number };
};

type Bookmark = {
  id: string; title: string; slug: string; summary: string | null;
  thumbnail: string | null; topic: TopicBadge; readTime: number;
  viewCount: number;
  _count: { likes: number; comments: number };
};

type HistoryItem = {
  article: {
    id: string; title: string; slug: string; thumbnail: string | null;
    topic: TopicBadge; readTime: number; author: { name: string };
    summary: string | null;
  };
  progress: number;
  readAt: Date;
};

type Draft = {
  id: string; title: string; slug: string; summary: string | null;
  topicId: string; createdAt: Date; updatedAt: Date;
  status: 'DRAFT' | 'PENDING' | 'REJECTED';
  content: string; thumbnail: string | null;
  topic: { label: string; slug: string; color: string | null };
  rejectionReason?: string;
};

type Tab = 'articles' | 'drafts' | 'bookmarks' | 'history' | 'followers' | 'following' | 'ratings' | 'reviews' | 'shop' | 'contrib';

type AuthorRatingStats = {
  ratings: Array<{
    userId: string;
    score: number;
    review: string | null;
    hidden: boolean;
    createdAt: Date;
    updatedAt: Date;
    user: { id: string; name: string; image: string | null };
  }>;
  totalCount: number;
  averageScore: number;
  totalRatedArticles: number;
};

/* ── Sub-components ─────────────────────────────────────────── */
const ARTICLE_SORTS: { value: ProfileArticleSort; label: string }[] = [
  { value: 'newest', label: 'Mới nhất' },
  { value: 'oldest', label: 'Cũ nhất' },
  { value: 'views', label: 'Xem nhiều' },
  { value: 'likes', label: 'Thích nhiều' },
];

function ArticleList({ articles: initialArticles, totalArticles: initialTotal, totalPages: initialTotalPages, userId }: {
  articles: Article[];
  totalArticles: number;
  totalPages: number;
  userId: string;
}) {
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<ProfileArticleSort>('newest');
  const [articles, setArticles] = useState(initialArticles);
  const [total, setTotal] = useState(initialTotal);
  const [totalPages, setTotalPages] = useState(initialTotalPages);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async (newPage: number, newSort: ProfileArticleSort) => {
    setLoading(true);
    try {
      const { getProfileArticlesAction } = await import('@/features/member/actions/profile');
      const result = await getProfileArticlesAction(userId, newPage, undefined, newSort);
      if (result.success && result.data) {
        setArticles(result.data as Article[]);
        setPage(newPage);
        setTotal(result.total);
        setTotalPages(result.totalPages ?? 0);
      }
    } finally {
      setLoading(false);
    }
  };

  const goToPage = (newPage: number) => {
    if (newPage === page || newPage < 1 || newPage > totalPages) return;
    load(newPage, sort);
  };

  const changeSort = (next: ProfileArticleSort) => {
    if (next === sort) return;
    setSort(next);
    load(1, next);
  };

  const togglePin = async (a: Article) => {
    setBusy(a.id); setError(null);
    const res = await togglePinArticleAction(a.id);
    setBusy(null);
    if (!res.success) { setError(res.error); return; }
    await load(page, sort); // pinned articles move to the top
  };

  const remove = async (a: Article) => {
    const lost = a._count.comments + a._count.likes > 0 ? ` ${a._count.likes} lượt thích và ${a._count.comments} bình luận cũng sẽ mất.` : '';
    if (!confirm(`Xoá vĩnh viễn bài "${a.title}"?${lost} Không thể hoàn tác.`)) return;
    setBusy(a.id); setError(null);
    const res = await deleteMemberArticleAction(a.id);
    setBusy(null);
    if (!res.success) { setError(res.error); return; }
    const lastOnPage = articles.length === 1 && page > 1;
    await load(lastOnPage ? page - 1 : page, sort);
  };

  if (total === 0)
    return (
      <EmptyState art="articles" title="Bạn chưa đăng bài viết nào" description="Chia sẻ điều bạn biết, bài đầu tiên sẽ hiện ở đây."
        action={<Link href="/write" className="ui-pill ui-pill-primary">Viết bài mới</Link>} />
    );

  const ownerBtn = 'ui-glass flex h-9 w-9 items-center justify-center rounded-full text-ink transition-colors disabled:opacity-50';

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <nav aria-label="Sắp xếp" className="ui-segmented">
          {ARTICLE_SORTS.map(o => (
            <button key={o.value} type="button" onClick={() => changeSort(o.value)} disabled={loading} aria-pressed={sort === o.value} className={sort === o.value ? 'is-active' : undefined}>
              {o.label}
            </button>
          ))}
        </nav>
      </div>
      {error && <p role="alert" className="mb-4 text-sm text-rose-600">{error}</p>}

      <div className={cn("grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 transition-opacity duration-500", loading ? "opacity-50" : "opacity-100")}>
        {articles.map((a, i) => (
          <ProfileArticleCard key={a.id} article={a as any} index={i} featurePinned
            actions={<>
              <Link href={`/analytics?article=${a.id}`} aria-label="Xem hiệu suất" title="Xem hiệu suất"
                className={cn(ownerBtn, 'hover:text-[var(--color-primary)]')}>
                <BarChart3 className="h-4 w-4" />
              </Link>
              <button type="button" onClick={() => togglePin(a)} disabled={busy === a.id}
                aria-label={a.pinnedAt ? 'Bỏ ghim' : 'Ghim lên đầu'} title={a.pinnedAt ? 'Bỏ ghim' : 'Ghim lên đầu'}
                className={cn(ownerBtn, a.pinnedAt ? 'text-[var(--color-primary)]' : 'hover:text-[var(--color-primary)]')}>
                {a.pinnedAt ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
              </button>
              <button type="button" onClick={() => remove(a)} disabled={busy === a.id}
                aria-label="Xoá bài viết" title="Xoá bài viết" className={cn(ownerBtn, 'hover:text-rose-600')}>
                <Trash2 className="h-4 w-4" />
              </button>
            </>} />
        ))}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-1 mt-12 pt-6 border-t border-zinc-200 dark:border-white/5">
          <button
            onClick={() => goToPage(page - 1)}
            disabled={page === 1 || loading}
            className="px-3 py-1.5 text-xs font-bold text-zinc-500 hover:text-primary disabled:opacity-30 transition-colors"
          >
            ‹ Trước
          </button>
          {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
            <button
              key={p}
              onClick={() => goToPage(p)}
              disabled={loading}
              className={cn(
                "w-8 h-8 rounded-full text-sm font-medium transition-colors",
                p === page ? "bg-ink text-[var(--ui-canvas)]" : "text-muted hover:bg-ink/[0.06]"
              )}
            >
              {p}
            </button>
          ))}
          <button
            onClick={() => goToPage(page + 1)}
            disabled={page === totalPages || loading}
            className="px-3 py-1.5 text-xs font-bold text-zinc-500 hover:text-primary disabled:opacity-30 transition-colors"
          >
            Sau ›
          </button>
        </div>
      )}
    </div>
  );
}

function BookmarkList({ bookmarks }: { bookmarks: Bookmark[] }) {
  if (bookmarks.length === 0)
    return (
      <EmptyState art="bookmark" title="Chưa lưu bài viết nào" description="Bấm biểu tượng lưu trên bài viết để đọc lại sau." />
    );

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
      {bookmarks.map((b, i) => (
        <ProfileArticleCard key={b.id} article={b as any} index={i} />
      ))}
    </div>
  );
}

function HistoryList({ history }: { history: HistoryItem[] }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (history.length === 0)
    return (
      <EmptyState art="history" title="Chưa có lịch sử đọc" description="Bài bạn đã đọc sẽ hiện ở đây để dễ tìm lại." />
    );
  return (
    <div className="space-y-4">
      {history.map(({ article, progress }, i) => (
        <GlanceTrigger key={article.id} article={article as any}>
          <Link 
            href={`/article/${article.slug}`} 
            style={{ animationDelay: `${i * 70}ms` }}
            className="ui-glass-card group flex items-center gap-4 p-3 md:p-4 rounded-2xl animate-in fade-in slide-in-from-bottom-2 fill-mode-both"
          >
            <div className="w-14 h-14 md:w-16 md:h-16 rounded-xl overflow-hidden shrink-0 relative">
              {article.thumbnail
                ? <Image src={article.thumbnail} fill sizes="64px" className="object-cover" alt="" />
                : <div className="ui-thumb-fallback !p-2 !text-[10px]" data-hue={article.title.length % 6} />}
              {progress >= 0.95 && (
                 <div className="absolute inset-0 bg-primary/20 backdrop-blur-[2px] max-md:backdrop-blur-none flex items-center justify-center">
                    <Heart className="w-6 h-6 text-white animate-pulse" />
                 </div>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="text-[15px] font-semibold text-ink line-clamp-1 mb-0.5">{article.title}</h3>
              {article.summary && (
                <p className="text-xs md:text-xs text-zinc-500 dark:text-slate-400 line-clamp-1 mb-1.5 md:mb-2 leading-relaxed">
                  {article.summary}
                </p>
              )}
              <div className="mt-2.5 flex items-end gap-6">
                <div className="flex-1 space-y-2">
                   <div className="flex items-center justify-between text-xs text-muted">
                      <span>Tiến độ đọc</span>
                      <span className="text-primary font-bold">{Math.round(progress * 100)}%</span>
                   </div>
                   <div className="h-1 w-full bg-ink/[0.08] rounded-full overflow-hidden">
                      <div className="h-full bg-brand rounded-full transition-all duration-1000" style={{ width: `${progress * 100}%` }} />
                   </div>
                </div>
              </div>
            </div>
          </Link>
        </GlanceTrigger>
      ))}
    </div>
  );
}

function DraftList({ drafts }: { drafts: Draft[] }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const [items, setItems] = useState(drafts);
  const [deleting, setDeleting] = useState<string | null>(null);

  const getStatusInfo = (status: string) => {
    switch (status) {
      case 'PENDING':
        return { 
          label: 'Đang chờ duyệt', 
          color: 'text-amber-500 bg-amber-500/10 border-amber-500/20',
          icon: Clock
        };
      case 'REJECTED':
        return { 
          label: 'Cần chỉnh sửa', 
          color: 'text-rose-500 bg-rose-500/10 border-rose-500/20',
          icon: AlertCircle
        };
      default:
        return { 
          label: 'Bản nháp', 
          color: 'text-zinc-500 bg-zinc-500/10 border-zinc-500/10',
          icon: FileText
        };
    }
  };

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!confirm('Xoá bản nháp này?')) return;
    setDeleting(id);
    const result = await deleteMemberArticleAction(id);
    if (result.success) {
      setItems(prev => prev.filter(d => d.id !== id));
    }
    setDeleting(null);
  };

  if (items.length === 0)
    return (
      <EmptyState art="drafts" title="Chưa có bản nháp nào" description="Bài đang viết dở sẽ được lưu ở đây."
        action={<Link href="/write" className="ui-pill ui-pill-primary">Bắt đầu viết</Link>} />
    );

  return (
    <div className="space-y-6">
      {items.map((d, index) => {
        const words = countWords(d.content || '');
        const readTime = Math.max(1, Math.ceil(words / 200));
        const s = getStatusInfo(d.status);
        const StatusIcon = s.icon;
        
        return (
          <Link 
            key={d.id} 
            href={d.status === 'PENDING' ? '#' : `/write/${d.id}`}
            style={{ animationDelay: `${index * 80}ms` }}
            className={cn(
              "ui-glass-card group w-full rounded-3xl p-2 md:p-3 flex flex-col md:flex-row gap-0 md:gap-5 animate-in fade-in slide-in-from-bottom-4 fill-mode-both",
              d.status === 'PENDING' && "pointer-events-none opacity-80"
            )}
          >
            <div className="w-full md:w-[240px] aspect-[16/9] md:aspect-square lg:aspect-[16/10] rounded-[1.25rem] overflow-hidden relative shrink-0">
               {d.thumbnail ? (
                  <Image src={d.thumbnail} fill sizes="240px" className="object-cover transition-transform duration-700 group-hover:scale-110" alt={d.title || 'Draft'} />
               ) : (
                  <div className="ui-thumb-fallback" data-hue={d.topic.label.length % 6} />
               )}
               <div className="absolute inset-x-0 top-3 px-3 flex justify-between items-start">
                  <span className={cn("flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium backdrop-blur-md border bg-surface/80", s.color)}>
                     <StatusIcon className="w-3 h-3" />
                     {s.label}
                  </span>
               </div>
               <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-zinc-900/60 to-transparent flex items-end p-4">
                  <span className="text-xs font-semibold text-white px-2.5 py-1 rounded-lg bg-white/20 backdrop-blur-md border border-white/20">
                    {d.topic.label}
                  </span>
               </div>
            </div>

            <div className="flex-1 flex flex-col p-4 md:p-0 md:py-2">
              <h3 className="text-lg font-semibold tracking-tight text-ink leading-snug line-clamp-1 mb-1.5">
                {d.title || 'Draft: Chưa có tiêu đề'}
              </h3>
              <p className="text-[11px] md:text-xs text-zinc-500 dark:text-slate-400 line-clamp-2 leading-relaxed mb-4 md:mb-6">
                {d.summary || 'Trình soạn thảo Zen đang lưu giữ những ý tưởng tuyệt vời nhất của bạn.'}
              </p>

              {d.status === 'REJECTED' && d.rejectionReason && (
                <div className="mb-4 md:mb-6 p-3 md:p-4 bg-rose-50/50 dark:bg-rose-500/5 border border-rose-100 dark:border-rose-500/10 rounded-xl md:rounded-2xl">
                  <div className="flex items-center gap-2 mb-1.5 text-xs font-semibold text-rose-500">
                    <AlertCircle className="w-3 md:w-3.5 h-3 md:h-3.5" /> Phản hồi từ Admin
                  </div>
                  <p className="text-xs font-semibold text-rose-600 dark:text-rose-400 leading-normal italic line-clamp-2">
                    &ldquo;{d.rejectionReason}&rdquo;
                  </p>
                </div>
              )}

              <div className="mt-auto flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-1.5 bg-zinc-100 dark:bg-white/5 px-2.5 py-1 rounded-lg">
                  <FileText className="w-3 h-3 text-zinc-400" />
                  <span className="text-xs font-semibold text-zinc-500 tabular-nums">{words} từ</span>
                </div>
                <div className="flex items-center gap-1.5 bg-zinc-100 dark:bg-white/5 px-2.5 py-1 rounded-lg">
                  <Clock className="w-3 h-3 text-zinc-400" />
                  <span className="text-xs font-semibold text-zinc-500 tabular-nums">{readTime}m đọc</span>
                </div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-400 ml-auto">
                  <Calendar className="w-3 h-3 opacity-60" />
                  <span>{mounted ? timeAgo(d.updatedAt) : ''}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-row md:flex-col items-center justify-center gap-2 p-4 pt-0 md:p-0 md:pl-2">
               <div className={cn(
                 "flex-1 md:flex-none flex items-center justify-center gap-2 px-6 md:px-4 py-3 rounded-full transition-all duration-300",
                 d.status === 'PENDING' ? "bg-zinc-100 dark:bg-white/5 text-zinc-400 cursor-not-allowed" : "bg-primary/10 hover:bg-brand text-primary hover:text-white"
               )}>
                  <PenLine className="w-4 h-4" />
                  <span className="text-sm font-medium">{d.status === 'PENDING' ? 'Đang duyệt' : 'Viết tiếp'}</span>
               </div>
               {d.status !== 'PENDING' && (
                 <button onClick={(e) => handleDelete(d.id, e)} disabled={deleting === d.id} className="p-3 text-zinc-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-[1.25rem] transition-all disabled:opacity-30 relative z-10">
                    <Trash2 className="w-4 h-4" />
                 </button>
               )}
            </div>
          </Link>
        );
      })}
    </div>
  );
}

function FollowerList({ followers, totalFollowers, totalPages, userId }: {
  followers: { id: string; name: string | null; image: string | null; bio: string | null; articleCount: number; username?: string | null }[];
  totalFollowers: number;
  totalPages: number;
  userId: string;
}) {
  const [page, setPage] = useState(1);
  const [items, setItems] = useState(followers);
  const [loading, setLoading] = useState(false);

  const goToPage = async (newPage: number) => {
    if (newPage === page || newPage < 1 || newPage > totalPages) return;
    setLoading(true);
    try {
      const { getFollowersAction } = await import('@/features/member/actions/profile-follow');
      const result = await getFollowersAction(userId, newPage);
      if (result.success && result.data) {
        setItems(result.data);
        setPage(newPage);
      }
    } finally {
      setLoading(false);
    }
  };

  if (totalFollowers === 0)
    return (
      <EmptyState art="people" title="Chưa có người theo dõi" description="Viết đều tay và chia sẻ trang của bạn để mọi người tìm thấy." />
    );

  return (
    <div>
      <div className={cn("ui-glass rounded-3xl p-1.5 transition-opacity duration-500", loading ? "opacity-50" : "opacity-100")}>
        {items.map((f, i) => (
          <Link key={f.id} href={`/@${f.username ?? f.id}`} style={{ animationDelay: `${i * 50}ms` }} className="flex items-center gap-3 md:gap-4 px-3 md:px-4 py-2 md:py-3 rounded-[1.125rem] hover:bg-ink/[0.04] transition-colors animate-in fade-in slide-in-from-left-2 fill-mode-both cursor-pointer">
            <div className="relative w-8 h-8 md:w-10 md:h-10 shrink-0">
             <Image src={f.image ?? `https://ui-avatars.com/api/?name=${encodeURIComponent(f.name ?? 'User')}&background=e2e8f0&color=0f172a`} fill unoptimized sizes="40px" className="rounded-full object-cover border border-zinc-200 dark:border-white/10" alt={f.name ?? ''} />
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="text-[15px] font-medium text-ink truncate">{f.name}</h3>
              {f.bio && <p className="text-[13px] text-muted truncate mt-0.5">{f.bio}</p>}
            </div>
            <span className="text-[13px] text-muted shrink-0">{f.articleCount} bài</span>
          </Link>
        ))}
      </div>
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-1 mt-8 pt-4 border-t border-zinc-200 dark:border-white/5">
          <button onClick={() => goToPage(page - 1)} disabled={page === 1 || loading} className="px-3 py-1.5 text-xs font-bold text-zinc-500 hover:text-primary transition-colors">‹ Trước</button>
          <button onClick={() => goToPage(page + 1)} disabled={page === totalPages || loading} className="px-3 py-1.5 text-xs font-bold text-zinc-500 hover:text-primary transition-colors">Sau ›</button>
        </div>
      )}
    </div>
  );
}

function FollowingList({ following, totalFollowing, totalPages, userId, isOwner }: {
  following: { id: string; name: string | null; image: string | null; bio: string | null; articleCount: number; username?: string | null }[];
  totalFollowing: number;
  totalPages: number;
  userId: string;
  isOwner: boolean;
}) {
  const [page, setPage] = useState(1);
  const [items, setItems] = useState(following);
  const [loading, setLoading] = useState(false);
  const [unfollowingId, setUnfollowingId] = useState<string | null>(null);

  const goToPage = async (newPage: number) => {
    if (newPage === page || newPage < 1 || newPage > totalPages) return;
    setLoading(true);
    try {
      const { getFollowingAction } = await import('@/features/member/actions/profile-follow');
      const result = await getFollowingAction(userId, newPage);
      if (result.success && result.data) {
        setItems(result.data);
        setPage(newPage);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleUnfollow = async (e: React.MouseEvent, targetId: string) => {
    e.preventDefault();
    if (!isOwner) return;
    setUnfollowingId(targetId);
    try {
      const { toggleFollowAction } = await import('@/features/member/actions/follow');
      const res = await toggleFollowAction(targetId);
      if (res.success && !res.isFollowing) {
        setItems(prev => prev.filter(f => f.id !== targetId));
      }
    } finally {
      setUnfollowingId(null);
    }
  };

  if (totalFollowing === 0)
    return (
      <EmptyState art="people" title={isOwner ? 'Bạn chưa theo dõi ai' : 'Chưa theo dõi ai'}
        description={isOwner ? 'Theo dõi người viết bạn thích để thấy bài mới của họ trên trang chủ.' : undefined}
        action={isOwner ? <Link href="/authors" className="ui-pill ui-pill-glass">Khám phá cộng đồng</Link> : undefined} />
    );

  return (
    <div>
      <div className={cn("ui-glass rounded-3xl p-1.5 transition-opacity duration-500", loading ? "opacity-50" : "opacity-100")}>
        {items.map((f, i) => (
          <Link key={f.id} href={`/@${f.username ?? f.id}`} style={{ animationDelay: `${i * 50}ms` }} className="group flex items-center justify-between gap-3 md:gap-4 px-3 md:px-4 py-2 md:py-3 rounded-[1.125rem] hover:bg-ink/[0.04] transition-colors animate-in fade-in slide-in-from-left-2 fill-mode-both cursor-pointer">
            <div className="flex items-center gap-3 md:gap-4 min-w-0 flex-1">
              <div className="relative w-8 h-8 md:w-10 md:h-10 shrink-0">
               <Image src={f.image ?? `https://ui-avatars.com/api/?name=${encodeURIComponent(f.name ?? 'User')}&background=e2e8f0&color=0f172a`} fill unoptimized sizes="40px" className="rounded-full object-cover border border-zinc-200 dark:border-white/10" alt={f.name ?? ''} />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-[15px] font-medium text-ink truncate">{f.name}</h3>
                {f.bio && <p className="text-[13px] text-muted truncate mt-0.5">{f.bio}</p>}
              </div>
            </div>
            <div className="flex items-center gap-4 shrink-0">
              {isOwner && (
                <button onClick={(e) => handleUnfollow(e, f.id)} disabled={unfollowingId === f.id} className="p-2 text-zinc-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-xl transition-all">
                  <UserMinus className={cn("w-4 h-4", unfollowingId === f.id && "animate-pulse")} />
                </button>
              )}
            </div>
          </Link>
        ))}
      </div>
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-1 mt-8 pt-4 border-t border-zinc-200 dark:border-white/5">
          <button onClick={() => goToPage(page - 1)} disabled={page === 1 || loading} className="px-3 py-1.5 text-xs font-bold text-zinc-500 hover:text-primary transition-colors">‹ Trước</button>
          <button onClick={() => goToPage(page + 1)} disabled={page === totalPages || loading} className="px-3 py-1.5 text-xs font-bold text-zinc-500 hover:text-primary transition-colors">Sau ›</button>
        </div>
      )}
    </div>
  );
}

function RatingsDashboard({ data: initialData }: { data: AuthorRatingStats | null }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!initialData || initialData.totalCount === 0)
    return (
      <EmptyState art="comment" title="Chưa có đánh giá nào" description="Đánh giá của người đọc cho bài viết của bạn sẽ hiện ở đây." />
    );

  return (
    <div className="space-y-6 md:space-y-8">
      <div className="grid grid-cols-3 gap-2 md:gap-4">
        <div className="ui-glass rounded-2xl md:rounded-3xl p-3 md:p-5 text-center">
          <p className="text-xl md:text-3xl font-semibold text-zinc-800 dark:text-white">{initialData.averageScore.toFixed(1)}</p>
          <div className="flex items-center justify-center md:gap-0.5 mt-1 md:mt-2">
            {[1, 2, 3, 4, 5].map(i => (
              <Star key={i} className={cn("w-2.5 h-2.5 md:w-3.5 md:h-3.5", i <= Math.round(initialData.averageScore) ? "text-yellow-400 fill-yellow-400" : "text-zinc-300 dark:text-zinc-800")} />
            ))}
          </div>
          <p className="text-[13px] text-muted mt-2 md:mt-3">Điểm TB</p>
        </div>
        <div className="ui-glass rounded-2xl md:rounded-3xl p-3 md:p-5 text-center">
          <p className="text-xl md:text-3xl font-semibold text-zinc-800 dark:text-white">{initialData.totalCount}</p>
          <p className="text-[13px] text-muted mt-2 md:mt-3">Đánh giá</p>
        </div>
        <div className="ui-glass rounded-2xl md:rounded-3xl p-3 md:p-5 text-center">
          <p className="text-xl md:text-3xl font-semibold text-zinc-800 dark:text-white">{initialData.totalRatedArticles}</p>
          <p className="text-[13px] text-muted mt-2 md:mt-3">Bài viết</p>
        </div>
      </div>

      <div className="space-y-4">
        <h4 className="text-lg font-semibold text-ink">Nhận xét mới nhất</h4>
        {initialData.ratings.filter(r => r.review).slice(0, 10).map(r => (
          <div key={`${r.userId}-${r.createdAt}`} className="ui-glass flex gap-4 p-5 rounded-3xl">
            <div className="relative w-10 h-10 shrink-0">
               <Image src={r.user.image ?? `https://ui-avatars.com/api/?name=${encodeURIComponent(r.user.name)}&size=32`} alt={r.user.name} fill unoptimized sizes="40px" className="rounded-full object-cover" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1.5">
                <span className="text-sm font-bold text-zinc-800 dark:text-white">{r.user.name}</span>
                <div className="flex items-center gap-0.5">
                  {[1, 2, 3, 4, 5].map(i => (
                    <Star key={i} className={cn("w-3 h-3", i <= r.score ? "text-yellow-400 fill-yellow-400" : "text-zinc-200 dark:text-zinc-800")} />
                  ))}
                </div>
              </div>
              <p className="text-sm text-zinc-600 dark:text-slate-400 leading-relaxed font-medium italic">&ldquo;{r.review}&rdquo;</p>
              <p className="mt-3 text-xs font-bold text-zinc-400 tabular-nums">{mounted ? new Date(r.createdAt).toLocaleDateString('vi-VN') : ''}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ── Shop (owner) ───────────────────────────────────────────── */
function ShopPanel({ shop }: { shop: { canSell: boolean; products: MyProduct[] } }) {
  const sales = shop.products.reduce((n, p) => n + p.sales, 0);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-zinc-500">
          {shop.products.filter(p => p.status === 'PUBLISHED').length} đang bán · {sales} lượt bán ·{' '}
          <Link href="/earnings" className="text-primary hover:underline">Thu nhập</Link>
        </p>
        <div className="flex gap-2">
          <Link href="/shop/manage" className="ui-button ui-button-secondary"><Store className="w-4 h-4" /> Quản lý</Link>
          {shop.canSell && <Link href="/shop/manage/new" className="ui-button"><Plus className="w-4 h-4" /> Thêm sản phẩm</Link>}
        </div>
      </div>
      {!shop.canSell && <p className="text-[11px] rounded-lg px-3 py-2 bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">Quyền bán sản phẩm của bạn đã bị tắt; sản phẩm đang ẩn khỏi cửa hàng. Người đã mua vẫn tải được.</p>}
      {shop.products.length === 0 ? (
        <EmptyState art="shop" title="Bạn chưa có sản phẩm nào" description="Sản phẩm đang bán sẽ hiện trên trang cá nhân của bạn." />
      ) : <MyProductList products={shop.products} />}
    </div>
  );
}

const SOCIAL_LINKS = [
  { key: 'websiteUrl',   icon: Globe,     label: 'Website' },
  { key: 'facebookUrl',  icon: Facebook,  label: 'Facebook' },
  { key: 'instagramUrl', icon: Instagram, label: 'Instagram' },
  { key: 'twitterUrl',   icon: Twitter,   label: 'X' },
  { key: 'linkedinUrl',  icon: Linkedin,  label: 'LinkedIn' },
  { key: 'githubUrl',    icon: Github,    label: 'GitHub' },
  { key: 'youtubeUrl',   icon: Youtube,   label: 'YouTube' },
  { key: 'tiktokUrl',    icon: Music,     label: 'TikTok' },
] as const;

export default function ProfileClient({
  user, articles, totalArticles, totalArticlePages, bookmarks, history, drafts, followers, totalFollowers, totalFollowerPages, following, totalFollowing, totalFollowingPages, isOwner, canWrite, ratingsData, shop = null, reviews = null, contributions = null
}: {
  user: { id: string; name: string | null; image: string | null; bio: string | null; createdAt: Date; avatarUrl: string; totalViews: number; totalLikes: number; username?: string | null; _count: { articles: number } };
  articles: Article[]; totalArticles: number; totalArticlePages: number; bookmarks: { articles: Bookmark[]; total: number } | null; history: HistoryItem[] | null; drafts: Draft[] | null; followers: any[]; totalFollowers: number; totalFollowerPages: number; following: any[]; totalFollowing: number; totalFollowingPages: number; isOwner: boolean; canWrite: boolean; ratingsData: AuthorRatingStats | null;
  /** The owner's own products, when they sell or have sold. */
  shop?: { canSell: boolean; products: MyProduct[] } | null;
  /** Reviews others wrote about the owner (sessions and products). */
  reviews?: MemberReviewSummary | null;
  /** The owner's prompts and glossary terms, whatever their review status. */
  contributions?: { prompts: PromptRow[]; terms: ContributedTerm[] } | null;
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const initialTab = (searchParams.get('tab') as Tab) || 'articles';
  const [tab, setTab] = useState<Tab>(initialTab);

  useEffect(() => {
    const t = searchParams.get('tab') as Tab;
    if (t && ['articles', 'drafts', 'bookmarks', 'history', 'followers', 'following', 'ratings', 'reviews', 'shop', 'contrib'].includes(t)) {
      setTab(t);
    }
  }, [searchParams]);

  const handleTabChange = (newTab: Tab) => {
    setTab(newTab);
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', newTab);
    router.push(`?${params.toString()}`, { scroll: false });
  };

  const tabDefs = ([
    { key: 'articles' as Tab, icon: FileText, label: 'Bài viết', count: totalArticles, show: true },
    { key: 'drafts' as Tab, icon: PenLine, label: 'Bản nháp', count: drafts?.length ?? 0, show: isOwner && canWrite },
    { key: 'bookmarks' as Tab, icon: Bookmark, label: 'Đã lưu', count: bookmarks?.total ?? 0, show: isOwner },
    { key: 'history' as Tab, icon: History, label: 'Lịch sử', count: history?.length ?? 0, show: isOwner },
    { key: 'followers' as Tab, icon: Heart, label: 'Người theo dõi', count: totalFollowers, show: true },
    { key: 'following' as Tab, icon: UserCheck, label: 'Đang theo dõi', count: totalFollowing, show: true },
    { key: 'ratings' as Tab, icon: Star, label: 'Đánh giá', count: ratingsData?.totalCount ?? 0, show: isOwner && canWrite },
    { key: 'reviews' as Tab, icon: MessageSquareText, label: 'Nhận xét', count: reviews?.count ?? 0, show: isOwner && !!reviews && reviews.count > 0 },
    { key: 'shop' as Tab, icon: Store, label: 'Cửa hàng', count: shop?.products.length ?? 0, show: isOwner && !!shop },
    { key: 'contrib' as Tab, icon: Sparkles, label: 'Đóng góp', count: (contributions?.prompts.length ?? 0) + (contributions?.terms.length ?? 0), show: isOwner && !!contributions },
  ] as const).filter(t => t.show);

  const socials = SOCIAL_LINKS.filter(({ key }) => !!(user as any)[key]);
  const current = tabDefs.find(t => t.key === tab);

  return (
    <div className="flex flex-col lg:flex-row gap-8 lg:gap-10 items-start">
      <aside className="w-full lg:w-[260px] flex-shrink-0 lg:sticky lg:top-24 order-1">
        <div className="relative flex flex-col items-start text-left lg:pl-5">
          {isOwner && (
            <Link href="/settings" aria-label="Cài đặt" title="Cài đặt"
              className="ui-pill-glass absolute right-0 top-0 z-10 hidden h-10 w-10 lg:flex items-center justify-center rounded-full text-muted transition-colors hover:text-ink">
              <Settings className="h-[18px] w-[18px]" aria-hidden="true" />
            </Link>
          )}
          <div className="ui-profile-head">
            <div className="relative lg:-mt-[84px] h-20 w-20 shrink-0 lg:h-28 lg:w-28 overflow-hidden rounded-full bg-surface ring-4 ring-[var(--ui-canvas)] shadow-[0_12px_32px_-12px_rgb(15_23_42/0.35)]">
            <Image src={user.avatarUrl} alt={user.name ?? ''} fill unoptimized priority sizes="112px" className="object-cover" />
          </div>
            <div className="ui-profile-name min-w-0">
              <h1 className="line-clamp-1 lg:line-clamp-2 text-[1.1875rem] lg:mt-4 lg:text-[1.75rem] font-semibold leading-tight tracking-[-0.025em] text-[var(--color-primary)] lg:text-ink">{user.name}</h1>
              {user.username && <p className="mt-0.5 text-sm lg:text-[15px] text-muted">@{user.username}</p>}
            </div>
          </div>
          {user.bio && <p className="mt-3 text-[15px] leading-relaxed text-ink/80">{user.bio}</p>}

          <dl className="ui-profile-stats mt-5">
            {[
              { label: 'lượt xem', value: fmtViews(user.totalViews) },
              { label: 'lượt thích', value: fmtViews(user.totalLikes) },
              { label: 'người theo dõi', value: fmtViews(totalFollowers) },
            ].map(s => (
              <div key={s.label}><dd>{s.value}</dd><dt>{s.label}</dt></div>
            ))}
          </dl>

          {isOwner && canWrite && (
            <div className="ui-profile-actions mt-5 lg:mt-6">
              <Link href="/write" className="ui-pill ui-pill-primary"><PenLine className="h-4 w-4" /> Viết bài mới</Link>
              <Link href="/analytics" className="ui-pill ui-pill-glass"><BarChart3 className="h-4 w-4" /> Phân tích</Link>
            </div>
          )}

          {socials.length > 0 && (
            <div className="mt-5 flex flex-wrap gap-2">
              {socials.map(({ key, icon: Icon, label }) => (
                <a key={key} href={(user as any)[key]} target="_blank" rel="noopener noreferrer" title={label} aria-label={label}
                  className="ui-glass flex h-9 w-9 items-center justify-center rounded-full text-muted transition-colors hover:text-ink">
                  <Icon className="h-4 w-4" />
                </a>
              ))}
            </div>
          )}
        </div>

        {/* Sections: a vertical list on desktop */}
        <nav aria-label="Mục" className="ui-side-nav mt-8 hidden lg:flex">
          {tabDefs.map(({ key, icon: Icon, label, count }) => (
            <button key={key} type="button" onClick={() => handleTabChange(key)} aria-current={tab === key ? 'page' : undefined}>
              <Icon className="h-4 w-4" />
              <span className="flex-1 text-left">{label}</span>
              {count > 0 && <span className="tabular-nums text-muted">{count}</span>}
            </button>
          ))}
        </nav>
      </aside>

      <main className="w-full min-w-0 flex-1 order-2 animate-in fade-in slide-in-from-bottom-4 duration-700">
        {/* Sections: a scrollable segmented control on phones and tablets */}
        <div className="mb-6 lg:hidden">
        <nav aria-label="Mục" className="ui-segmented">
          {tabDefs.map(({ key, icon: Icon, label }) => (
            <button key={key} type="button" onClick={() => handleTabChange(key)} aria-current={tab === key ? 'page' : undefined}>
              <Icon className="h-4 w-4" /> {label}
            </button>
          ))}
        </nav>
        </div>

        <h2 className="mb-6 hidden text-[1.75rem] font-semibold tracking-[-0.025em] text-ink lg:block">{current?.label}</h2>

        <div className="pb-20">
          {tab === 'articles' && <ArticleList articles={articles} totalArticles={totalArticles} totalPages={totalArticlePages} userId={user.id} />}
          {tab === 'drafts' && <DraftList drafts={drafts ?? []} />}
          {tab === 'bookmarks' && <BookmarkList bookmarks={bookmarks?.articles ?? []} />}
          {tab === 'history' && <HistoryList history={history ?? []} />}
          {tab === 'followers' && <FollowerList followers={followers} totalFollowers={totalFollowers} totalPages={totalFollowerPages} userId={user.id} />}
          {tab === 'following' && <FollowingList following={following} totalFollowing={totalFollowing} totalPages={totalFollowingPages} userId={user.id} isOwner={isOwner} />}
          {tab === 'ratings' && isOwner && canWrite && <RatingsDashboard data={ratingsData} />}
          {tab === 'shop' && isOwner && shop && <ShopPanel shop={shop} />}
          {tab === 'contrib' && isOwner && contributions && <ProfileContributions owner name={user.name ?? 'Bạn'} prompts={contributions.prompts} terms={contributions.terms} />}
          {tab === 'reviews' && isOwner && reviews && <MemberReviews subjectId={user.id} subjectName={user.name ?? 'bạn'} summary={reviews} viewerId={user.id} />}
        </div>
      </main>
    </div>
  );
}
