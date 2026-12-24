'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Heart, Bookmark, Share2 } from 'lucide-react';
import { useInteractionOptional } from '@/features/articles/context/ArticleInteractionContext';
import Avatar from '@/components/shared/Avatar';
import FollowPill from './FollowPill';
import Link from 'next/link';
import ShareMenu from '@/components/shared/ShareMenu';
import { useSession } from 'next-auth/react';
import { Coffee } from 'lucide-react';
import DonateButton from '@/features/donations/components/DonateButton';

/** Donate stands out in warm pink next to the blue Follow; the author's own status uses a soft tint of it. */
const donateXs = 'inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-white bg-gradient-to-r from-rose-500 to-pink-500 shadow-[0_4px_12px_-6px_rgb(244_63_94/0.8)] transition-all hover:from-rose-600 hover:to-pink-600 active:scale-95 [&>svg]:h-3.5 [&>svg]:w-3.5';
const pillXs = 'inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-rose-600 bg-rose-50 ring-1 ring-rose-200 transition-colors hover:bg-rose-100 dark:text-rose-300 dark:bg-rose-500/15 dark:ring-rose-400/30 dark:hover:bg-rose-500/25 [&>svg]:h-3.5 [&>svg]:w-3.5';

export default function FloatingInteractionHub({ 
  className,
  hideAuthor = false,
  donation = 'none',
  articleId,
  compact = false,
}: { 
  className?: string;
  hideAuthor?: boolean;
  /** Whether the author can receive donations ('needs-account': a creator without a payout account yet). */
  donation?: 'ready' | 'needs-account' | 'none';
  articleId?: string;
  /** The buttons in one row, when something else shares the column's height. */
  compact?: boolean;
}) {
  const interaction = useInteractionOptional();
  const { data: session } = useSession();
  
  const liked = interaction?.liked ?? false;
  const likes = interaction?.likes ?? 0;
  const likePending = interaction?.likePending ?? false;
  const handleLike = interaction?.handleLike ?? (() => {});
  const bookmarked = interaction?.bookmarked ?? false;
  const bookmarkPending = interaction?.bookmarkPending ?? false;
  const handleBookmark = interaction?.handleBookmark ?? (() => {});
  const readProgress = interaction?.readProgress ?? 0;
  const author = interaction?.author ?? { id: '', name: '', image: null, articleCount: 0, bio: null };
  const isFollowing = interaction?.isFollowing ?? false;
  const followerCount = interaction?.followerCount ?? 0;
  const followPending = interaction?.followPending ?? false;
  const handleFollow = interaction?.handleFollow ?? (() => {});
  const sidebarsVisible = interaction?.sidebarsVisible ?? true;
  const showSidebars = interaction?.showSidebars ?? (() => {});
  const hideSidebars = interaction?.hideSidebars ?? (() => {});

  const [focusActive, setFocusActive] = useState(false);

  useEffect(() => {
    const handler = (e: Event) => {
      setFocusActive((e as CustomEvent).detail?.active ?? false);
    };
    window.addEventListener('focus-mode-changed', handler);
    return () => window.removeEventListener('focus-mode-changed', handler);
  }, []);

  const handleMouseEnter = () => {
    showSidebars();
  };

  const handleMouseLeave = () => {
    hideSidebars();
  };

  return (
    <div 
      className={`flex flex-col items-start gap-8 sticky top-28 h-fit py-4 transition-opacity duration-500 group/hub w-44 ${
        focusActive ? 'pointer-events-none !opacity-0' : 'xl:opacity-60 xl:hover:opacity-100 opacity-100'
      } ${className || ''}`}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      {/* Full-height Hover Trigger Zone (Desktop only) */}
      <div 
        className="hidden xl:block absolute top-[-100vh] bottom-[-100vh] -left-10 -right-20 z-[-1] pointer-events-auto"
        onMouseEnter={handleMouseEnter}
      />
      {/* Author Section (Minimalist Vertical) */}
      {!hideAuthor && (
        <div className="flex flex-col items-start gap-4 group/author w-full">
          <div className="flex flex-col items-start gap-3 w-full">
            <Link 
              href={`/@${author.username || author.id}`}
              className="relative block shrink-0"
            >
              <div className="absolute inset-0 rounded-full bg-primary/20 blur-md opacity-0 group-hover/author:opacity-100 transition-opacity duration-300" />
              <div className="relative rounded-full p-[1.5px] bg-white dark:bg-slate-800 ring-1 ring-zinc-200 dark:ring-white/10 group-hover/author:ring-primary/40 transition-all duration-300 shadow-sm">
                <div className="rounded-full overflow-hidden w-11 h-11 bg-zinc-100 dark:bg-slate-900 border border-zinc-100 dark:border-white/5">
                  <Avatar src={author.image} name={author.name} size={44} className="w-full h-full object-cover" />
                </div>
              </div>
            </Link>
            
            <div className="relative group/name">
              <Link href={`/@${author.username || author.id}`} className="text-[16px] font-bold text-zinc-900 dark:text-white leading-tight hover:text-primary transition-colors">
                {author.name}
              </Link>
              <div className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-full mb-2 px-2.5 py-1.5 rounded-lg bg-zinc-900 dark:bg-slate-100 text-white dark:text-zinc-900 text-xs font-semibold whitespace-nowrap opacity-0 scale-95 group-hover/name:opacity-100 group-hover/name:scale-100 transition-all duration-200 shadow-lg origin-bottom">
                Xem trang cá nhân
                <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-zinc-900 dark:border-t-zinc-100" />
              </div>
            </div>
          </div>

          {author.bio && (
            <div className="w-full">
              <p className="text-[13px] text-zinc-600 dark:text-slate-400 leading-[1.5] font-medium opacity-80 italic">
                {author.bio}
              </p>
            </div>
          )}

          {session?.user?.id && session.user.id === author.id ? (
            // The author: where donations stand, instead of following themselves.
            donation === 'ready' ? (
              <Link href="/earnings" className={pillXs} title="Bạn đọc đang thấy nút Donate ở bài này"><Coffee /> Đang nhận ủng hộ</Link>
            ) : donation === 'needs-account' ? (
              <Link href="/settings?tab=payout" className={pillXs} title="Thêm tài khoản nhận tiền để bạn đọc có thể ủng hộ bạn"><Coffee /> Bật nhận ủng hộ</Link>
            ) : null
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <FollowPill following={isFollowing} pending={followPending} onClick={handleFollow} size="xs" />
              {donation === 'ready' && author.id && (
                <DonateButton recipientId={author.id} recipientName={author.name} articleId={articleId} className={donateXs} />
              )}
            </div>
          )}
        </div>
      )}

      <div className={compact ? '-ml-2.5 flex items-start gap-1.5' : 'flex flex-col items-start gap-6'}>
        {/* Like Button */}
        <button
          onClick={handleLike}
          disabled={likePending}
          className={`group/btn flex flex-col items-center gap-1.5 transition-all duration-300 ${
            liked ? 'text-rose-500 scale-110' : 'text-zinc-400 hover:text-zinc-800 dark:hover:text-white'
          }`}
        >
          <div className={`p-2.5 rounded-full transition-all duration-300 ${
            liked ? 'bg-rose-50 dark:bg-rose-500/10' : 'hover:bg-zinc-100 dark:hover:bg-white/5'
          }`}>
            <Heart className={`w-[22px] h-[22px] ${liked ? 'fill-current' : ''}`} />
          </div>
          <span className="text-[13px] font-bold">{likes}</span>
        </button>

        {/* Bookmark Button */}
        <button
          onClick={handleBookmark}
          disabled={bookmarkPending}
          className={`group/btn p-2.5 rounded-full transition-all duration-300 ${
            bookmarked 
              ? 'text-primary bg-primary/10 scale-110' 
              : 'text-zinc-400 hover:text-zinc-800 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/5'
          }`}
        >
          <Bookmark className={`w-[22px] h-[22px] ${bookmarked ? 'fill-current' : ''}`} />
        </button>

        {/* Share Button */}
        <ShareMenu
          align="left"
          trigger={
            <span className="p-2.5 rounded-full text-zinc-400 hover:text-zinc-800 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/5 transition-all duration-300 inline-flex">
              <Share2 className="w-[22px] h-[22px]" />
            </span>
          }
        />
      </div>
    </div>
  );
}
