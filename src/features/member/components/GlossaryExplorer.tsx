'use client';

import React, { useState, useEffect, useTransition, useRef } from 'react';
import { Search, Lightbulb, X } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useDebounce } from '@/hooks/useDebounce';
import GlossarySubmissionModal from './GlossarySubmissionModal';
import type { TopicItem } from '@/features/admin/actions/topic';

const LETTERS = ['', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''), '#'];

interface GlossaryExplorerProps {
  search?: string;
  letter?: string;
  topics: TopicItem[];
}

/** Header, search and A–Z filter of /glossary, laid out like /authors. */
export default function GlossaryExplorer({ search: initialSearch = '', letter: initialLetter = '', topics }: GlossaryExplorerProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState(initialSearch);
  const [isSubmissionOpen, setIsSubmissionOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const debouncedSearch = useDebounce(search, 400);

  const updateUrl = (updates: Record<string, string>) => {
    const params = new URLSearchParams(searchParams.toString());
    Object.entries(updates).forEach(([k, v]) => (v ? params.set(k, v) : params.delete(k)));
    params.delete('page');
    const qs = params.toString();
    startTransition(() => router.push(qs ? `/glossary?${qs}` : '/glossary', { scroll: false }));
  };

  // Search and letter filter are exclusive: typing clears the letter.
  useEffect(() => {
    if (debouncedSearch === initialSearch) return;
    updateUrl({ search: debouncedSearch, letter: '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  useEffect(() => {
    document.body.classList.toggle('glossary-loading', isPending);
    return () => document.body.classList.remove('glossary-loading');
  }, [isPending]);

  return (
    <>
      <style jsx global>{`
        .glossary-loading [data-glossary-list] { opacity: 0.5; pointer-events: none; transition: opacity 0.2s ease; }
      `}</style>

      <header className="ui-shop-head">
        <h1>Thuật ngữ<span>.</span></h1>
        <p>Định nghĩa ngắn gọn bằng tiếng Việt cho các khái niệm lập trình, AI, DevOps và BIM, kèm bài viết liên quan.</p>
      </header>

      <div className="ui-shop-filters">
        <div className="flex w-full flex-col items-center gap-3 sm:flex-row sm:justify-center">
          <form className="ui-shop-search" onSubmit={e => { e.preventDefault(); updateUrl({ search, letter: '' }); }}>
            <Search className="pointer-events-none h-4 w-4 shrink-0 text-muted" />
            <input ref={inputRef} value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Tìm thuật ngữ" aria-label="Tìm thuật ngữ"
              className="min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-muted" />
            {search && (
              <button type="button" aria-label="Xoá tìm kiếm" onClick={() => { setSearch(''); inputRef.current?.focus(); }}
                className="-mr-1 rounded-full p-1 text-muted transition-colors hover:text-ink">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </form>
          <button type="button" onClick={() => setIsSubmissionOpen(true)} className="ui-pill ui-pill-glass !h-[2.875rem] shrink-0">
            <Lightbulb className="h-4 w-4 text-amber-500" /> Đóng góp
          </button>
        </div>

        <nav className="ui-segmented" aria-label="Lọc theo chữ cái">
          {LETTERS.map(l => (
            <button key={l || 'all'} type="button" aria-pressed={initialLetter === l}
              onClick={() => { setSearch(''); updateUrl({ letter: l, search: '' }); }}
              className={`!px-3 tabular-nums ${initialLetter === l ? 'is-active' : ''}`}>
              {l || 'Tất cả'}
            </button>
          ))}
        </nav>
      </div>

      <GlossarySubmissionModal isOpen={isSubmissionOpen} onClose={() => setIsSubmissionOpen(false)} topics={topics} />
    </>
  );
}
