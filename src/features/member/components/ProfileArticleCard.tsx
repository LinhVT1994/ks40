'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Eye, Heart, Clock, MessageSquare } from 'lucide-react';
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
  _count: { likes: number; comments: number };
};

interface ProfileArticleCardProps {
  article: ProfileArticle;
  index?: number;
  className?: string;
  showReadTime?: boolean;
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
}: ProfileArticleCardProps) {
  return (
    <GlanceTrigger article={article as any}>
      <Link
        href={`/article/${article.slug}`}
        style={{ animationDelay: `${index * 60}ms` }}
        className={cn('ui-glass-card group flex h-full flex-col rounded-3xl animate-in fade-in slide-in-from-bottom-4 fill-mode-both', className)}
      >
        <div className="p-2 pb-0">
          <div className="relative aspect-[16/9] overflow-hidden rounded-[1.25rem]">
            {article.thumbnail ? (
              <Image
                src={article.thumbnail}
                fill
                sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 360px"
                className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                style={{ objectPosition: article.thumbnailPosition ?? '50% 50%' }}
                alt=""
              />
            ) : (
              <div className="ui-thumb-fallback" data-hue={hueOf(article.topic.label)}><span>{article.topic.label}</span></div>
            )}
          </div>
        </div>

        <div className="flex flex-1 flex-col px-5 pb-5 pt-3.5">
          <p className="ui-kicker">{article.topic.label}</p>
          <h3 className="mt-1 text-lg font-semibold leading-snug tracking-tight text-ink line-clamp-2">{article.title}</h3>
          {article.summary && <p className="mt-1.5 text-sm leading-relaxed text-muted line-clamp-2">{article.summary}</p>}

          <div className="mt-auto flex items-center gap-4 pt-4 text-xs text-muted tabular-nums">
            <span className="inline-flex items-center gap-1"><Eye className="h-3.5 w-3.5" />{fmtViews(article.viewCount)}</span>
            <span className="inline-flex items-center gap-1"><Heart className="h-3.5 w-3.5" />{fmtViews(article._count.likes)}</span>
            <span className="inline-flex items-center gap-1"><MessageSquare className="h-3.5 w-3.5" />{fmtViews(article._count.comments)}</span>
            {showReadTime && <span className="ml-auto inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{article.readTime} phút</span>}
          </div>
        </div>
      </Link>
    </GlanceTrigger>
  );
}
