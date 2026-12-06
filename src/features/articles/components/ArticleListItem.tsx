'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Heart, MessageCircle, Clock, Eye, Bookmark, Star, Lock, Play } from 'lucide-react';
import { GlanceTrigger } from '@/features/member/components/GlancePreview';
import { cn } from '@/lib/utils';
import type { ArticleCard } from '@/features/articles/actions/article';
import ShortModal from '@/features/shorts/components/ShortModal';
import HoverVideo, { canHover } from '@/features/shorts/components/HoverVideo';


interface ArticleListItemProps {
  article: ArticleCard;
  isBookmarked?: boolean;
  onBookmark?: (e: React.MouseEvent, id: string) => void;
  highlight?: (text: string) => React.ReactNode;
}

const BADGE_LABELS: Record<string, string> = {
  HOT: 'Hot',
  NEW: 'New',
  TRENDING: 'Trending',
  FEATURED: 'Featured',
};

function formatViews(n: number) {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

/** Stable 0–5 tint per topic for covers without an image. */
function hueOf(key: string) {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return h % 6;
}

function formatDate(date: Date | null) {
  if (!date) return '';
  const d = new Date(date);
  const day = d.getDate().toString().padStart(2, '0');
  const month = (d.getMonth() + 1).toString().padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

export default function ArticleListItem({
  article,
  isBookmarked,
  onBookmark,
  highlight,
  hideShort = false,
}: ArticleListItemProps & { hideShort?: boolean }) {
  // Pages that hide Shorts drop the badge, the hover preview and the modal together.
  const short = hideShort ? undefined : article.short;
  const renderText = (text: string) => (highlight ? highlight(text) : text);
  const [watching, setWatching] = useState(false);
  // Resting the pointer on an article with an uploaded Short previews it, silently, in the thumbnail.
  const [previewing, setPreviewing] = useState(false);
  const preview = short?.videoUrl;

  const authorHref = `/@${article.author.username || article.author.id}`;
  const bookmark = onBookmark && (
    <button
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); onBookmark(e, article.id); }}
      className={cn('relative z-40 -m-1 p-1 transition-colors pointer-events-auto', isBookmarked ? 'text-primary' : 'text-zinc-400 hover:text-primary dark:text-white/30')}
      title={isBookmarked ? 'Bỏ lưu' : 'Lưu bài viết'}
      aria-label={isBookmarked ? 'Bỏ lưu' : 'Lưu bài viết'}
    >
      <Bookmark className={cn('w-4 h-4', isBookmarked && 'fill-current')} />
    </button>
  );

  return (
    <article className="group relative ui-article-row"
      onMouseEnter={preview ? () => { if (canHover()) setPreviewing(true); } : undefined}
      onMouseLeave={preview ? () => setPreviewing(false) : undefined}>
      <GlanceTrigger article={article}>
        <div className="relative flex items-center gap-4 p-4 sm:gap-7 sm:p-6 cursor-pointer">
          {/* The whole row opens the article; links inside sit above this. */}
          <Link href={`/article/${article.slug}`} className="absolute inset-0 z-0" aria-label={article.title} />

          <div className="relative z-10 min-w-0 flex-1 pointer-events-none">
            <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
              <Link href={`/topic/${article.topic.slug}`} className="ui-kicker relative z-30 pointer-events-auto hover:text-primary">
                {article.topic.label}
              </Link>
              {article.audience === 'PREMIUM' && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.12em] text-amber-600 dark:text-amber-400"><Star className="w-3 h-3 fill-current" /> Premium</span>
              )}
              {article.audience === 'MEMBERS' && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.12em] text-zinc-500"><Lock className="w-3 h-3" /> Hội viên</span>
              )}
              {article.badges.slice(0, 1).map(b => (
                <span key={b} className="text-[10px] font-bold uppercase tracking-[0.12em] text-zinc-500">{BADGE_LABELS[b] ?? b}</span>
              ))}
            </div>

            <h3 className="font-display text-lg font-semibold leading-[1.2] tracking-[-0.02em] text-zinc-900 dark:text-white sm:text-[1.375rem] line-clamp-3">
              {renderText(article.title)}
            </h3>

            {article.summary && (
              <p className="ui-dek mt-1.5 line-clamp-2 text-sm sm:text-[15px]">{renderText(article.summary)}</p>
            )}

            <div className="mt-3.5 flex items-center justify-between gap-3">
              <div className="ui-byline min-w-0 flex-nowrap whitespace-nowrap text-xs sm:flex-wrap sm:text-[13px]">
                <Link href={authorHref} className="relative z-30 pointer-events-auto hover:text-primary"><strong>{article.author.name}</strong></Link>
                {article.publishedAt && <span className="hidden sm:inline">{formatDate(article.publishedAt)}</span>}
                <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" />{article.readTime}<span className="hidden sm:inline">&nbsp;phút đọc</span><span className="sm:hidden">&nbsp;ph</span></span>
                <span className="hidden sm:inline-flex items-center gap-1"><Heart className="w-3 h-3" />{article._count.likes}</span>
                <span className="hidden sm:inline-flex items-center gap-1"><MessageCircle className="w-3 h-3" />{article._count.comments}</span>
                <span className="hidden 2xl:inline-flex items-center gap-1"><Eye className="w-3 h-3" />{formatViews(article.viewCount)}</span>
                {(article.ratingCount ?? 0) > 0 && <span className="hidden 2xl:inline-flex items-center gap-1 text-amber-600 dark:text-amber-400"><Star className="w-3 h-3 fill-current" />{(article.avgRating ?? 0).toFixed(1)}</span>}
              </div>
              {bookmark}
            </div>
          </div>

          <div className="relative z-10 aspect-[4/3] w-24 shrink-0 overflow-hidden rounded-xl bg-zinc-100 pointer-events-none sm:w-44 2xl:w-52 dark:bg-white/5">
            {article.thumbnail ? (
              <Image
                src={article.thumbnail}
                alt=""
                fill
                sizes="(max-width: 640px) 96px, (max-width: 1536px) 160px, 192px"
                className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
                style={{ objectPosition: article.thumbnailPosition ?? '50% 50%' }}
              />
            ) : (
              <div className="ui-thumb-fallback text-sm sm:text-base" data-hue={hueOf(article.topic.slug)}>
                <span className="line-clamp-2">{article.topic.label}</span>
              </div>
            )}
            {preview && <HoverVideo src={preview} active={previewing} />}
            {/* The article has a video summary: play it here, over the list */}
            {short && (
              <button type="button" onClick={e => { e.preventDefault(); e.stopPropagation(); setWatching(true); }}
                title={`Xem Short: ${short.title}`} aria-label={`Xem Short tóm tắt: ${short.title}`}
                className="pointer-events-auto absolute bottom-1.5 left-1.5 z-30 inline-flex items-center gap-1 rounded-full bg-black/65 py-1 pl-1.5 pr-2 text-[10px] font-semibold text-white ring-1 ring-white/15 backdrop-blur-md transition-colors hover:bg-black/80 sm:bottom-2 sm:left-2 sm:text-[11px]">
                <span className="grid h-4 w-4 place-items-center rounded-full bg-white text-zinc-900"><Play className="ml-px h-2.5 w-2.5 fill-current" /></span>
                Short
              </button>
            )}
          </div>
        </div>
      </GlanceTrigger>
      {watching && short && <ShortModal short={short} onClose={() => setWatching(false)} />}
    </article>
  );
}
