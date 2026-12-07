'use client';

import Image from 'next/image';
import React, { useState, useEffect, useTransition } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { useSearchParams } from 'next/navigation';
import {
  Heart, Eye, Clock, FileText, Store, UserPlus, UserCheck, Calendar, ChevronDown,
  Globe, Facebook, Instagram, Twitter, Linkedin, Github, Youtube, Music,
  MessageSquareText, Sparkles,
} from 'lucide-react';
import { toggleFollowAction } from '@/features/member/actions/follow';
import { GlanceTrigger } from '@/features/member/components/GlancePreview';
import ProfileArticleCard from '@/features/member/components/ProfileArticleCard';
import { cn } from '@/lib/utils';
import BookConsultationButton from '@/features/consultations/components/BookConsultationButton';
import DonateButton from '@/features/donations/components/DonateButton';
import MemberReviews, { Stars } from '@/features/member/components/MemberReviews';
import type { MemberReviewSummary } from '@/features/member/server/reviews';
import type { PublicPackage } from '@/features/consultations/actions/consultation';
import ProductCard from '@/features/shop/components/ProductCard';
import type { ProductCard as ShopProduct } from '@/features/shop/actions/products';
import EmptyState from '@/components/shared/EmptyState';
import ProfileContributions from '@/features/member/components/ProfileContributions';
import type { ContributedTerm } from '@/features/member/server/contributions';
import type { PromptSummary } from '@/features/tools/prompts/server/queries';

/* ── Helpers ───────────────────────────────────────────── */
function fmtViews(n: number) {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}

function fmtDate(d: Date | string) {
  return new Date(d).toLocaleDateString('vi-VN', { month: 'long', year: 'numeric' });
}

/* ── Types ─────────────────────────────────────────────── */
type TopicBadge = { label: string; color: string | null };

type Article = {
  id: string; title: string; slug: string; summary: string | null;
  thumbnail: string | null; thumbnailPosition: string | null;
  topic: TopicBadge; readTime: number; viewCount: number; publishedAt: Date | null;
  _count: { likes: number; comments: number };
};

type Follower = {
  id: string; name: string | null; image: string | null;
  bio: string | null; articleCount: number; username?: string | null;
};

/* ── Props ─────────────────────────────────────────────── */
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

type Props = {
  user: {
    id: string;
    name: string | null;
    image: string | null;
    bio: string | null;
    createdAt: Date;
    avatarUrl: string;
    totalViews: number;
    totalLikes: number;
    username?: string | null;
    _count: { articles: number };
    websiteUrl?: string | null;
    facebookUrl?: string | null;
    instagramUrl?: string | null;
    twitterUrl?: string | null;
    linkedinUrl?: string | null;
    githubUrl?: string | null;
    youtubeUrl?: string | null;
  };
  articles: Article[];
  followers: Follower[];
  isFollowing: boolean;
  followerCount: number;
  /** Present when the author accepts 1:1 consultations. */
  consultation?: { intro: string | null; packages: PublicPackage[] } | null;
  /** The author's products on sale. */
  products?: ShopProduct[];
  reviews: MemberReviewSummary;
  /** Readers can send this author money (they have an account to be paid into). */
  acceptsDonations?: boolean;
  /** Published prompts and glossary terms they contributed. */
  contributions?: { prompts: PromptSummary[]; terms: ContributedTerm[] };
};

type View = 'articles' | 'shop' | 'contrib' | 'reviews';

/* ── Main Component ────────────────────────────────────── */
export default function PublicProfileClient({ user, articles, followers, isFollowing: initialFollowing, followerCount: initialCount, consultation, products = [], reviews, acceptsDonations = false, contributions = { prompts: [], terms: [] } }: Props) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const { data: session } = useSession();
  const [isFollowing, setIsFollowing] = useState(initialFollowing);
  const [followerCount, setFollowerCount] = useState(initialCount);
  const [isPending, startTransition] = useTransition();
  const searchParams = useSearchParams();
  // Reviews matter for members who offer something: consultations or products (or who already have some).
  const showReviews = reviews.count > 0 || !!consultation || products.length > 0;
  const contributionCount = contributions.prompts.length + contributions.terms.length;
  const tabs = ([
    ['articles', FileText, 'Bài viết', user._count.articles],
    ...(products.length > 0 ? [['shop', Store, 'Cửa hàng', products.length]] : []),
    ...(contributionCount > 0 ? [['contrib', Sparkles, 'Đóng góp', contributionCount]] : []),
    ...(showReviews ? [['reviews', MessageSquareText, 'Đánh giá', reviews.count]] : []),
  ] as [View, typeof FileText, string, number][]);
  const [view, setView] = useState<View>(() => {
    const t = searchParams.get('tab');
    return tabs.some(([v]) => v === t) ? (t as View) : 'articles';
  });
  const showView = (v: View) => {
    setView(v);
    const params = new URLSearchParams(searchParams.toString());
    if (v !== 'articles') params.set('tab', v); else params.delete('tab');
    const qs = params.toString();
    window.history.replaceState(null, '', qs ? `?${qs}` : window.location.pathname);
  };

  const handleFollow = () => {
    startTransition(async () => {
      const result = await toggleFollowAction(user.id);
      if (result.success) {
        setIsFollowing(result.isFollowing);
        setFollowerCount(result.followerCount);
      }
    });
  };

  return (
    <div className="flex flex-col lg:flex-row gap-10 items-start">
      {/* 1. Left Column: Identity & Follow - Fixed Sticky Rail */}
      <aside className="w-full lg:w-[280px] flex-shrink-0 lg:sticky lg:top-24 order-1">
        <div className="flex flex-col items-start text-left lg:pl-5">
          <div className="ui-profile-head">
            <div className="relative lg:-mt-[84px] h-20 w-20 shrink-0 lg:h-28 lg:w-28 overflow-hidden rounded-full bg-surface ring-4 ring-[var(--ui-canvas)] shadow-[0_12px_32px_-12px_rgb(15_23_42/0.35)]">
            <Image src={user.avatarUrl} alt={user.name ?? ''} fill unoptimized priority sizes="112px" className="object-cover" />
          </div>
            <div className="ui-profile-name min-w-0">
              <h1 className="line-clamp-1 lg:line-clamp-2 text-[1.1875rem] lg:mt-4 lg:text-[1.75rem] font-semibold leading-tight tracking-[-0.025em] text-[var(--color-primary)] lg:text-ink">{user.name}</h1>
              {user.username && <p className="mt-0.5 text-sm lg:text-[15px] text-muted">@{user.username}</p>}
            </div>
          </div>
          {reviews.count > 0 && (
            <button type="button" onClick={() => showView('reviews')} className="mt-2 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
              <Stars value={reviews.average} /> <strong className="font-semibold text-ink tabular-nums">{reviews.average.toFixed(1)}</strong> · {reviews.count} đánh giá
            </button>
          )}
          {user.bio && <p className="mt-3 text-[15px] leading-relaxed text-ink/80">{user.bio}</p>}

          <dl className="ui-profile-stats mt-5">
            {[
              { label: 'bài viết', value: fmtViews(user._count.articles) },
              { label: 'lượt xem', value: fmtViews(user.totalViews) },
              { label: 'lượt thích', value: fmtViews(user.totalLikes) },
              { label: 'người theo dõi', value: fmtViews(followerCount) },
            ].map(s => (
              <div key={s.label}><dd>{s.value}</dd><dt>{s.label}</dt></div>
            ))}
          </dl>

          <div className="ui-profile-actions mt-5 lg:mt-6">
            {session ? (
              <button type="button" onClick={handleFollow} disabled={isPending}
                className={cn('ui-pill', isFollowing ? 'ui-pill-glass' : 'ui-pill-primary')}>
                {isFollowing ? <><UserCheck className="h-4 w-4" /> Đang theo dõi</> : <><UserPlus className="h-4 w-4" /> Theo dõi</>}
              </button>
            ) : (
              <Link href="/login" className="ui-pill ui-pill-primary"><UserPlus className="h-4 w-4" /> Theo dõi</Link>
            )}
            {consultation && session?.user?.id !== user.id && (
              <BookConsultationButton hostId={user.id} hostName={user.name ?? 'tác giả'} intro={consultation.intro} packages={consultation.packages} />
            )}
            {acceptsDonations && <DonateButton recipientId={user.id} recipientName={user.name ?? 'tác giả'} />}
          </div>

          {SOCIAL_LINKS.some(({ key }) => !!(user as any)[key]) && (
            <div className="mt-5 flex flex-wrap gap-2">
              {SOCIAL_LINKS.map(({ key, icon: Icon, label }) => {
                const url = (user as any)[key];
                if (!url) return null;
                return (
                  <a key={key} href={url} target="_blank" rel="noopener noreferrer" title={label} aria-label={label}
                    className="ui-glass flex h-9 w-9 items-center justify-center rounded-full text-muted transition-colors hover:text-ink">
                    <Icon className="h-4 w-4" />
                  </a>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* Center Column & Social Wrapper */}
      <div className="w-full min-w-0 flex-1 flex flex-col lg:flex-row items-start relative order-3 lg:order-2 h-full min-h-[600px]">
        <main className="w-full animate-in fade-in slide-in-from-bottom-8 duration-1000 delay-150">
          {tabs.length > 1 && (
            <div role="tablist" aria-label="Nội dung" className="ui-segmented mb-8">
              {tabs.map(([v, Icon, label, n]) => (
                <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => showView(v)}>
                  <Icon className="h-4 w-4" /> {label} <span className="tabular-nums text-muted">{n}</span>
                </button>
              ))}
            </div>
          )}

          {view === 'reviews' ? (
            <MemberReviews subjectId={user.id} subjectName={user.name ?? 'thành viên này'} summary={reviews} viewerId={session?.user?.id} />
          ) : view === 'contrib' ? (
            <ProfileContributions name={user.name ?? 'Người này'} prompts={contributions.prompts} terms={contributions.terms} />
          ) : view === 'shop' ? (
            <section>
              <h2 className="sr-only">Cửa hàng ({products.length})</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {products.map(p => <ProductCard key={p.id} p={p} showSeller={false} />)}
              </div>
            </section>
          ) : (
          <section>
            {/* Visually hidden: the cards speak for themselves; the count lives in the stats row. */}
            <h2 className="sr-only">Bài viết ({articles.length})</h2>

            {articles.length === 0 ? (
              <EmptyState art="articles" title="Chưa có bài viết công khai" description={`${user.name ?? 'Người này'} chưa đăng bài nào. Theo dõi để được báo khi có bài mới.`} />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {articles.map((a, i) => (
                  <ProfileArticleCard 
                    key={a.id} 
                    article={a as any}
                    index={i}
                    featurePinned
                  />
                ))}
              </div>
            )}
          </section>
          )}
        </main>

      </div>
    </div>
  );
}
