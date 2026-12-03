import Image from 'next/image';
import React from 'react';
import Link from 'next/link';
import { Eye, Heart, ChevronRight } from 'lucide-react';

function fmt(n: number) {
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace('.', ',')}k`;
  return String(n);
}

type Article = {
  id: string; title: string; slug: string; thumbnail: string | null;
  topic: { label: string };
  viewCount: number;
  _count: { likes: number };
  author: { name: string | null };
};

export default function TopArticles({ articles }: { articles: Article[] }) {
  return (
    <section className="ui-admin-card pb-2" aria-labelledby="top-articles-heading">
      <div className="ui-admin-card-head">
        <h3 id="top-articles-heading">Bài viết nổi bật</h3>
        <Link href="/admin/documents">Xem tất cả <ChevronRight className="h-3.5 w-3.5" /></Link>
      </div>
      <ol>
        {articles.map((article, idx) => (
          <li key={article.id}>
            <Link href={`/article/${article.slug}`} target="_blank" className="ui-admin-row group">
              <span className="w-5 shrink-0 text-center font-display text-[15px] font-semibold text-muted/70 tabular-nums">{idx + 1}</span>
              <div className="relative aspect-[16/10] w-20 shrink-0 overflow-hidden rounded-[10px] bg-panel-soft">
                {article.thumbnail
                  ? <Image src={article.thumbnail} alt="" fill sizes="80px" className="object-cover" />
                  : <div className="ui-thumb-fallback !p-1.5 !text-[9px]" data-hue={article.title.length % 6}>{article.topic.label}</div>}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink transition-colors group-hover:text-primary">{article.title}</p>
                <p className="mt-0.5 truncate text-xs text-muted">{article.topic.label} · {article.author.name ?? 'Ẩn danh'}</p>
              </div>
              <div className="hidden shrink-0 items-center gap-4 text-xs font-medium text-muted tabular-nums sm:flex">
                <span className="flex items-center gap-1" title="Lượt xem"><Eye className="h-3.5 w-3.5" />{fmt(article.viewCount)}</span>
                <span className="flex w-8 items-center gap-1" title="Lượt thích"><Heart className="h-3.5 w-3.5" />{article._count.likes}</span>
              </div>
            </Link>
          </li>
        ))}
      </ol>
      {articles.length === 0 && <p className="px-6 py-10 text-center text-sm text-muted">Chưa có bài viết nào được đăng.</p>}
    </section>
  );
}
