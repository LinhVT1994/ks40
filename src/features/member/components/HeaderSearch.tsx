'use client';

import React, { useState, useRef, useEffect, useTransition } from 'react';
import { Search, X, Loader2, Package } from 'lucide-react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { getArticlesAction, type ArticleCard } from '@/features/articles/actions/article';
import { quickSearchAction, type QuickAuthor, type QuickProduct } from '@/features/member/actions/search';
import { motion, AnimatePresence } from 'framer-motion';


export default function HeaderSearch() {
  const router = useRouter();
  const inputRef   = useRef<HTMLInputElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const [query,     setQuery]     = useState('');
  const [results,   setResults]   = useState<ArticleCard[]>([]);
  const [authors,   setAuthors]   = useState<QuickAuthor[]>([]);
  const [products,  setProducts]  = useState<QuickProduct[]>([]);
  const [open,      setOpen]      = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [isPending, startTransition] = useTransition();
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Đóng dropdown khi click ngoài
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const search = (q: string) => {
    if (!q.trim()) { setResults([]); setAuthors([]); setProducts([]); setOpen(false); return; }
    startTransition(async () => {
      try {
        const [articles, more] = await Promise.all([
          getArticlesAction({ search: q, limit: 5, isQuickSearch: true }),
          quickSearchAction(q),
        ]);
        setResults(articles?.articles || []);
        setAuthors(more.authors);
        setProducts(more.products);
        setOpen(true);
      } catch (error) {
        console.error('Search failed:', error);
        setResults([]); setAuthors([]); setProducts([]);
      }
    });
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const q = e.target.value;
    setQuery(q);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => search(q), 300);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && query.trim()) {
      setOpen(false);
      router.push(`/search?q=${encodeURIComponent(query.trim())}`);
    }
    if (e.key === 'Escape') { setOpen(false); inputRef.current?.blur(); }
  };

  const handleClear = () => {
    setQuery('');
    setResults([]); setAuthors([]); setProducts([]);
    setOpen(false);
    inputRef.current?.focus();
  };

  const done = () => { setOpen(false); setQuery(''); };

  const isExpanded = open || query.length > 0 || isFocused;

  return (
    <div ref={wrapperRef} className="relative flex items-center justify-end">
      <motion.div 
        initial={false}
        animate={{ 
          width: isExpanded ? '320px' : '200px',
        }}
        transition={{ type: 'spring', damping: 25, stiffness: 200 }}
        className={`relative flex max-w-[24vw] items-center rounded-full overflow-visible transition-shadow duration-300 ${
          isExpanded ? 'bg-panel ring-2 ring-primary/25 shadow-md' : 'bg-ink/[0.06] hover:bg-ink/[0.09]'
        }`}
      >
        <div className={`absolute left-3.5 pointer-events-none transition-colors duration-300 ${isExpanded ? 'text-primary' : 'text-zinc-500'}`}>
          {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
        </div>

        <input
          ref={inputRef}
          aria-label="Tìm bài viết, thành viên, sản phẩm"
          type="text"
          value={query}
          onChange={handleChange}
          onFocus={() => { 
            setIsFocused(true);
            if (results.length + authors.length + products.length > 0) setOpen(true); 
          }}
          onBlur={() => setIsFocused(false)}
          onKeyDown={handleKeyDown}
          placeholder={isExpanded ? 'Bài viết, thành viên, sản phẩm…' : 'Tìm kiếm…'}
          className={`w-full bg-transparent pl-10 pr-10 py-2.5 text-sm outline-none text-zinc-800 dark:text-white placeholder:text-zinc-500 transition-all duration-300 ${isExpanded ? 'opacity-100' : 'opacity-70'}`}
        />

        {query && (
          <button onClick={handleClear} aria-label="Xóa tìm kiếm" className="absolute right-3 p-1 rounded-full hover:bg-zinc-200 dark:hover:bg-white/10 text-zinc-500 hover:text-zinc-600 dark:hover:text-white transition-colors">
            <X className="w-3.5 h-3.5" />
          </button>
        )}

        {/* Dropdown */}
        <AnimatePresence>
          {open && (
            <motion.div 
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 5 }}
              className="absolute top-[calc(100%+12px)] right-0 w-[150%] min-w-[340px] max-w-[480px] bg-panel border border-line/70 rounded-2xl shadow-2xl z-[1100] overflow-hidden origin-top-right"
            >
              {results.length + authors.length + products.length > 0 ? (
                <>
                  <div className="max-h-[70vh] overflow-y-auto py-1.5">
                    {results.length > 0 && <p className="ui-qs-head">Bài viết</p>}
                    {results.map(article => (
                      <Link key={article.id} href={`/article/${article.slug}`} onClick={done} className="ui-qs-row group">
                        <div className="ui-qs-pic rounded-lg bg-ink/[0.06] bg-cover bg-center text-muted"
                          style={article.thumbnail ? { backgroundImage: `url('${article.thumbnail}')`, backgroundPosition: article.thumbnailPosition ?? '50% 50%' } : undefined}>
                          {!article.thumbnail && article.title[0]}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[15px] font-medium text-ink">{article.title}</p>
                          <p className="truncate text-xs text-muted">{article.topic.label} · {article.readTime} phút đọc</p>
                        </div>
                      </Link>
                    ))}

                    {authors.length > 0 && <p className="ui-qs-head">Cộng đồng</p>}
                    {authors.map(a => (
                      <Link key={a.id} href={`/@${a.username ?? a.id}`} onClick={done} className="ui-qs-row group">
                        <div className="ui-qs-pic rounded-full bg-ink/[0.06] bg-cover bg-center text-muted"
                          style={a.image ? { backgroundImage: `url('${a.image}')` } : undefined}>
                          {!a.image && a.name[0]}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[15px] font-medium text-ink">{a.name}</p>
                          <p className="truncate text-xs text-muted">{a.username ? `@${a.username} · ` : ''}{a.articles} bài viết</p>
                        </div>
                      </Link>
                    ))}

                    {products.length > 0 && <p className="ui-qs-head">Sản phẩm</p>}
                    {products.map(p => (
                      <Link key={p.id} href={`/shop/${p.slug}`} onClick={done} className="ui-qs-row group">
                        <div className="ui-qs-pic rounded-lg bg-ink/[0.06] bg-cover bg-center text-muted"
                          style={p.coverImage ? { backgroundImage: `url('${p.coverImage}')` } : undefined}>
                          {!p.coverImage && <Package className="h-4 w-4" />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[15px] font-medium text-ink">{p.title}</p>
                          <p className="truncate text-xs text-muted">{p.category} · {p.price}</p>
                        </div>
                      </Link>
                    ))}
                  </div>
                  <div className="border-t border-line/60 px-4 py-2.5">
                    <Link href={`/search?q=${encodeURIComponent(query.trim())}`} onClick={done} className="ui-link text-[13px]">
                      Xem tất cả kết quả cho “{query}” ›
                    </Link>
                  </div>
                </>
              ) : (
                <div className="px-4 py-6 text-center text-sm text-muted">
                  Không tìm thấy kết quả nào cho “<span className="font-medium text-ink">{query}</span>”
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
