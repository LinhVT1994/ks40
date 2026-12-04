import React from 'react';
import Link from 'next/link';
import Avatar from '@/components/shared/Avatar';

function fmt(n: number) {
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace('.', ',')}k`;
  return String(n);
}

type Author = {
  id: string;
  name: string | null;
  image: string | null;
  username?: string | null;
  articleCount: number;
  totalViews: number;
};

export default function TopAuthors({ authors }: { authors: Author[] }) {
  const maxViews = authors[0]?.totalViews || 1;

  return (
    <section className="ui-admin-card pb-2" aria-labelledby="top-authors-heading">
      <div className="ui-admin-card-head"><h3 id="top-authors-heading">Tác giả nổi bật</h3></div>
      <ol>
        {authors.map(author => (
          <li key={author.id}>
            <Link href={`/@${author.username ?? author.id}`} className="ui-admin-row group">
              <Avatar src={author.image} name={author.name} size={32} className="!border-0" />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm font-semibold text-ink transition-colors group-hover:text-primary">{author.name}</span>
                  <span className="shrink-0 text-xs text-muted tabular-nums">{fmt(author.totalViews)} lượt xem</span>
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="h-1 flex-1 overflow-hidden rounded-full bg-ink/[0.06]">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${(author.totalViews / maxViews) * 100}%` }} />
                  </div>
                  <span className="shrink-0 text-[11px] text-muted tabular-nums">{author.articleCount} bài</span>
                </div>
              </div>
            </Link>
          </li>
        ))}
      </ol>
      {authors.length === 0 && <p className="px-6 py-10 text-center text-sm text-muted">Chưa có tác giả nào đăng bài.</p>}
    </section>
  );
}
