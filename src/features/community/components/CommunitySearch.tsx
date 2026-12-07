'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Search, X } from 'lucide-react';
import { useCommunityLinks } from './CommunityHost';

/**
 * The search over the community's posts, in the app's top bar: plain words search the posts' text, "#bim" opens that
 * hashtag. It keeps the words of the current search. compact: the shorter wording. flat: a quiet field that sits inside
 * the channels card. "/" focuses it from anywhere on the page.
 */
export default function CommunitySearch({ className = '', compact = false, flat = false }: { className?: string; compact?: boolean; flat?: boolean }) {
  const { c } = useCommunityLinks();
  const router = useRouter();
  const params = useSearchParams();
  const [query, setQuery] = useState(params.get('q') ?? (params.get('tag') ? `#${params.get('tag')}` : ''));
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      // Only the visible box (the top bar on wide screens, the mobile bar on small ones).
      if (!inputRef.current?.offsetParent) return;
      e.preventDefault();
      inputRef.current.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const search = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) { router.push(c('/community')); return; }
    const tag = /^#([\p{L}\p{N}_]+)$/u.exec(q);
    router.push(c(tag ? `/community?tag=${encodeURIComponent(tag[1])}` : `/community?q=${encodeURIComponent(q)}`));
    inputRef.current?.blur();
  };

  return (
    <form onSubmit={search} role="search" className={className}>
      <label className="sr-only">Tìm trong Cộng đồng</label>
      <div className={flat
        ? 'group flex h-10 items-center gap-2.5 rounded-2xl bg-ink/[0.04] pl-3 pr-1.5 transition focus-within:bg-white focus-within:ring-2 focus-within:ring-primary/25 dark:bg-white/[0.06] dark:focus-within:bg-white/[0.08]'
        : 'group flex h-10 items-center gap-2.5 rounded-full border border-line/80 bg-white/70 pl-3.5 pr-1.5 shadow-[0_1px_2px_rgb(15_23_42/0.04)] transition focus-within:border-primary/50 focus-within:bg-white focus-within:ring-[3px] focus-within:ring-primary/15 dark:bg-white/[0.05] dark:focus-within:bg-white/[0.08]'}>
        <Search className="h-4 w-4 shrink-0 text-muted transition group-focus-within:text-primary" />
        <input ref={inputRef} type="search" value={query} onChange={e => setQuery(e.target.value)}
          onKeyDown={e => { if (e.key === 'Escape') inputRef.current?.blur(); }}
          placeholder={compact ? 'Tìm bài, #hashtag' : 'Tìm bài trong Cộng đồng, hoặc #hashtag'}
          // 16px on phones: iOS zooms into smaller inputs.
          className="min-w-0 flex-1 bg-transparent text-[16px] lg:text-[14px] text-ink outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden" />
        {query ? (
          <button type="button" aria-label="Xoá từ khoá" onClick={() => { setQuery(''); inputRef.current?.focus(); }}
            className="rounded-full p-1.5 text-muted transition hover:bg-ink/[0.06] hover:text-ink"><X className="h-3.5 w-3.5" /></button>
        ) : (
          !flat && <kbd className="hidden rounded-md border border-line px-1.5 py-0.5 font-sans text-[11px] text-muted sm:inline">/</kbd>
        )}
      </div>
    </form>
  );
}
