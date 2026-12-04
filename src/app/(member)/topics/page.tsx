'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { getTopicTreeAction } from '@/features/admin/actions/topic';
import Link from 'next/link';
import { ChevronRight, Search, X } from 'lucide-react';
import EmptyState from '@/components/shared/EmptyState';

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Helper component to highlight matching text
function HighlightText({ text, query }: { text: string, query: string }) {
  if (!query.trim()) return <>{text}</>;
  
  const parts = text.split(new RegExp(`(${escapeRe(query)})`, 'gi'));
  return (
    <>
      {parts.map((part, i) => 
        part.toLowerCase() === query.toLowerCase() ? (
          <span key={i} className="text-primary dark:text-primary-light font-semibold">{part}</span>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </>
  );
}

export default function TopicsExplorerPage() {
  const [topicsTree, setTopicsTree] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  // Fetch data on client
  useEffect(() => {
    getTopicTreeAction().then(data => {
      setTopicsTree(data);
      setIsLoading(false);
    });
  }, []);

  const filteredTree = useMemo(() => {
    if (!searchQuery.trim()) {
      return topicsTree.filter(t => t.enabled && (t.children?.some((c: any) => c.enabled) || (t._count?.articles ?? 0) > 0));
    }

    const query = searchQuery.toLowerCase();
    return topicsTree
      .filter(t => t.enabled)
      .map(parent => {
        const matchingChildren = (parent.children ?? []).filter((c: any) => 
          c.enabled && c.label.toLowerCase().includes(query)
        );
        const parentMatches = parent.label.toLowerCase().includes(query);

        if (parentMatches || matchingChildren.length > 0) {
          return {
            ...parent,
            children: matchingChildren.length > 0 ? matchingChildren : (parentMatches ? parent.children : [])
          };
        }
        return null;
      })
      .filter(Boolean) as any[];
  }, [topicsTree, searchQuery]);

  // Calculate total topics (parents + children)
  const totalCount = useMemo(() => {
    return filteredTree.reduce((acc, parent) => {
      const childrenCount = (parent.children ?? []).filter((c: any) => c.enabled).length;
      return acc + 1 + childrenCount;
    }, 0);
  }, [filteredTree]);

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 pb-16 md:px-8 animate-in fade-in duration-500">
      <header className="ui-shop-head">
        <h1>Chủ đề<span>.</span></h1>
        <p>Nội dung trên Lenote được xếp theo từng lĩnh vực. Chọn một chủ đề để xem các bài viết và hướng dẫn trong đó.</p>
      </header>

      <div className="ui-shop-filters">
        <form className="ui-shop-search" onSubmit={e => e.preventDefault()}>
          <Search className="pointer-events-none h-4 w-4 shrink-0 text-muted" />
          <input ref={inputRef} value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
            placeholder="Tìm chủ đề" aria-label="Tìm chủ đề"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-muted" />
          {searchQuery && (
            <button type="button" aria-label="Xoá tìm kiếm" onClick={() => { setSearchQuery(''); inputRef.current?.focus(); }}
              className="-mr-1 rounded-full p-1 text-muted transition-colors hover:text-ink">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </form>
      </div>

      {isLoading ? (
        <>
          <p className="mt-10 mb-4 h-5" />
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-hidden>
            {[1, 2, 3, 4, 5, 6].map(i => <li key={i} className="h-44 rounded-3xl bg-ink/[0.05] animate-pulse" />)}
          </ul>
        </>
      ) : filteredTree.length === 0 ? (
        <EmptyState className="mt-10" art="search"
          title={searchQuery ? `Không tìm thấy chủ đề nào khớp với “${searchQuery}”` : 'Chưa có chủ đề nào'}
          action={searchQuery ? <button type="button" onClick={() => setSearchQuery('')} className="ui-link text-[15px]">Xoá tìm kiếm</button> : undefined} />
      ) : (
        <>
          <p className="mt-16 mb-6 text-sm text-muted">{searchQuery ? `${totalCount} kết quả cho “${searchQuery}”` : `${totalCount} chủ đề`}</p>
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filteredTree.map(parent => {
              const children = (parent.children ?? []).filter((c: any) => c.enabled);
              const color = parent.color || '#64748b';
              const articles = (parent._count?.articles ?? 0) + children.reduce((n: number, c: any) => n + (c._count?.articles ?? 0), 0);
              return (
                <li key={parent.id} className="ui-glass-card ui-author-card rounded-3xl">
                  {/* The whole card opens the parent topic; child chips sit above the link. */}
                  <Link href={`/topic/${parent.slug}`} className="absolute inset-0 z-[1] rounded-[inherit]" aria-label={parent.label} />
                  <div className="flex items-center gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-lg font-semibold"
                      style={{ backgroundColor: `${color}1f`, color }}>
                      {parent.label.slice(0, 1).toUpperCase()}
                    </span>
                    <h2 className="min-w-0 flex-1 truncate text-[17px] font-semibold leading-tight tracking-tight text-ink">
                      <HighlightText text={parent.label} query={searchQuery} />
                    </h2>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
                  </div>

                  {children.length > 0 ? (
                    <ul className="relative z-[2] mt-4 flex flex-wrap gap-1.5">
                      {children.map((child: any) => (
                        <li key={child.id}>
                          <Link href={`/topic/${child.slug}`}
                            className="inline-flex items-center gap-1 rounded-full bg-ink/[0.05] px-2.5 py-1 text-xs text-ink/80 transition-colors hover:bg-primary/10 hover:text-primary dark:bg-white/[0.08]">
                            <HighlightText text={child.label} query={searchQuery} />
                            <span className="tabular-nums text-muted">{child._count?.articles ?? 0}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-4 text-[15px] text-muted">Chưa có chủ đề con.</p>
                  )}

                  <p className="mt-auto flex flex-wrap gap-x-3 pt-4 text-[13px] text-muted">
                    <span><strong className="font-semibold text-ink">{articles}</strong> bài viết</span>
                    {children.length > 0 && <span><strong className="font-semibold text-ink">{children.length}</strong> chủ đề con</span>}
                  </p>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <p className="mt-16 text-center text-sm text-muted">
        Không thấy chủ đề phù hợp? <Link href="/search" className="ui-link">Thử tìm kiếm ›</Link>
      </p>
    </div>
  );
}
