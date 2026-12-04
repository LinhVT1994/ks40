'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Eye, Heart, Clock, MessageSquare, Pin } from 'lucide-react';
import { GlanceTrigger } from '@/features/member/components/GlancePreview';
import { cn } from '@/lib/utils';

export type ProfileArticle = {
  id: string;
  title: string;
  slug: string;
  summary: string | null;
  thumbnail: string | null;
  thumbnailPosition?: string | null;
  topic: { label: string; color: string | null };
  readTime: number;
  viewCount: number;
  publishedAt?: Date | string | null;
  pinnedAt?: Date | string | null;
  _count: { likes: number; comments: number };
};

interface ProfileArticleCardProps {
  article: ProfileArticle;
  index?: number;
  className?: string;
  showReadTime?: boolean;
  /** Owner controls (pin, delete), laid over the thumbnail's top-right corner outside the link. */
  actions?: React.ReactNode;
  /** Show a pinned article as a wide feature card spanning the whole grid row. */
  featurePinned?: boolean;
}

const fmtViews = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

/** Stable 0–5 tint per topic for cards without a thumbnail. */
function hueOf(key: string) {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return h % 6;
}

export default function ProfileArticleCard({
  article,
  index = 0,
  className,
  showReadTime = true,
  actions,
  featurePinned = false,
}: ProfileArticleCardProps) {
  const featured = featurePinned && !!article.pinnedAt;
  return (
    <div className={cn('group/card relative h-full', featured && 'col-span-full')}>
    <GlanceTrigger article={article as any}>
      <Link
        href={`/article/${article.slug}`}
        style={{ animationDelay: `${index * 60}ms` }}
        className={cn('ui-glass-card group flex h-full flex-col rounded-3xl animate-in fade-in slide-in-from-bottom-4 fill-mode-both', featured && 'md:flex-row', className)}
      >
        <div className={cn('p-2 pb-0', featured && 'md:w-[56%] md:shrink-0 md:pb-2')}>
          <div className={cn('relative aspect-[16/9] overflow-hidden rounded-[1.25rem]', featured && 'md:aspect-auto md:h-full md:min-h-[260px]')}>
            {article.thumbnail ? (
              <Image
                src={article.thumbnail}
                fill
                sizes={featured ? '(max-width: 768px) 100vw, 640px' : '(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 360px'}
                className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                style={{ objectPosition: article.thumbnailPosition ?? '50% 50%' }}
                alt=""
              />
            ) : (
              <div className="ui-thumb-fallback" data-hue={hueOf(article.topic.label)}><span>{article.topic.label}</span></div>
            )}
            {article.pinnedAt && (
              <span className="ui-glass absolute left-3 top-3 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-ink">
                <Pin className="h-3 w-3 text-[var(--color-primary)]" aria-hidden="true" /> Đã ghim
              </span>
            )}
          </div>
        </div>

        <div className={cn('flex flex-1 flex-col px-5 pb-5 pt-3.5', featured && 'md:justify-center md:px-8 md:py-8')}>
          <p className="ui-kicker">{article.topic.label}</p>
          <h3 className={cn('mt-1 font-semibold tracking-tight text-ink line-clamp-2', featured ? 'text-[1.375rem] leading-tight md:mt-2 md:text-[1.875rem] md:line-clamp-3' : 'text-lg leading-snug')}>{article.title}</h3>
          {article.summary && <p className={cn('mt-1.5 leading-relaxed text-muted', featured ? 'text-[15px] line-clamp-3 md:mt-3 md:text-base' : 'text-sm line-clamp-2')}>{article.summary}</p>}

          <div className={cn('mt-auto flex items-center gap-4 pt-4 text-xs text-muted tabular-nums', featured && 'md:mt-6')}>
            <span className="inline-flex items-center gap-1"><Eye className="h-3.5 w-3.5" />{fmtViews(article.viewCount)}</span>
            <span className="inline-flex items-center gap-1"><Heart className="h-3.5 w-3.5" />{fmtViews(article._count.likes)}</span>
            <span className="inline-flex items-center gap-1"><MessageSquare className="h-3.5 w-3.5" />{fmtViews(article._count.comments)}</span>
            {showReadTime && <span className="ml-auto inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{article.readTime} phút</span>}
          </div>
        </div>
      </Link>
    </GlanceTrigger>
      {/* Owner controls appear on hover (or keyboard focus) where there is a mouse; touch screens always show them. */}
      {actions && <div className="absolute right-4 top-4 z-10 flex gap-1.5 transition-opacity duration-150 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/card:opacity-100 focus-within:opacity-100">{actions}</div>}
    </div>
  );
}
