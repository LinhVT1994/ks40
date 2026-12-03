'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight } from 'lucide-react';

type NavArticle = {
  id: string;
  title: string;
  slug: string;
  summary: string | null;
  thumbnail: string | null;
  author: { name: string };
};

type Props = {
  prev: NavArticle | null;
  next: NavArticle | null;
};

/** Next/previous article: frosted panes that sit on the page's colour field instead of a dark banner. */
export default function ArticleNavigation({ prev, next }: Props) {
  if (!prev && !next) return null;

  return (
    <nav aria-label="Bài viết liền kề" className="ui-article-nav">
      {next && (
        <Link href={`/article/${next.slug}`} className="ui-article-nav-next group">
          <div className="min-w-0 flex-1">
            <p className="ui-kicker !text-primary">Bài tiếp theo</p>
            <h3>{next.title}</h3>
            {next.summary && <p className="ui-dek mt-1.5 line-clamp-2 text-[15px]">{next.summary}</p>}
            <span className="ui-link mt-3 inline-flex items-center gap-1 text-[15px]">Đọc tiếp <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></span>
          </div>
          {next.thumbnail && (
            <div className="ui-article-nav-pic" style={{ backgroundImage: `url('${next.thumbnail}')` }} aria-hidden />
          )}
        </Link>
      )}

      {prev && (
        <Link href={`/article/${prev.slug}`} className="ui-article-nav-prev group">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink/[0.06] text-muted transition-colors group-hover:bg-brand group-hover:text-white">
            <ArrowLeft className="h-4 w-4" />
          </span>
          <span className="min-w-0">
            <span className="block text-xs text-muted">Bài trước</span>
            <span className="block truncate text-[15px] font-medium text-ink">{prev.title}</span>
          </span>
        </Link>
      )}
    </nav>
  );
}
