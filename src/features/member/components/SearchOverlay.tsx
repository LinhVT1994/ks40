'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, BookOpen, Clock, FolderOpen, Search, Store, Users, X } from 'lucide-react';

const RECENT_KEY = 'lenote:recent-searches';
import { communityEnabled } from '@/features/community/lib/enabled';
const RECENT_MAX = 6;

const SHORTCUTS = [
  { href: '/topics', label: 'Chủ đề', icon: FolderOpen },
  { href: '/glossary', label: 'Thuật ngữ', icon: BookOpen },
  ...(communityEnabled() ? [{ href: '/community', label: 'Cộng đồng', icon: Users }] : []),
  { href: '/shop', label: 'Cửa hàng', icon: Store },
];

const readRecent = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, RECENT_MAX) : [];
  } catch { return []; }
};
const noopSubscribe = () => () => {};

/**
 * Full-screen search sheet for phones and narrow screens: a pill field with "Huỷ", recent searches
 * (kept on this device only) and shortcuts. Rendered in a portal so the header's blur can't clip it.
 */
export default function SearchOverlay({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const [recent, setRecent] = useState<string[]>(() => (typeof window === 'undefined' ? [] : readRecent()));

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    // Focus after the sheet is painted so iOS opens the keyboard.
    const t = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => { document.body.style.overflow = previous; document.removeEventListener('keydown', onKey); window.clearTimeout(t); };
  }, [onClose]);

  const go = (q: string) => {
    const text = q.trim();
    if (!text) return;
    const next = [text, ...recent.filter(r => r.toLowerCase() !== text.toLowerCase())].slice(0, RECENT_MAX);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* private mode */ }
    onClose();
    router.push(`/search?q=${encodeURIComponent(text)}`);
  };
  const clearRecent = () => {
    setRecent([]);
    try { localStorage.removeItem(RECENT_KEY); } catch { /* private mode */ }
  };

  if (!mounted) return null;
  return createPortal(
    <div className="fixed inset-0 z-[140] 2xl:hidden" role="dialog" aria-modal="true" aria-label="Tìm kiếm">
      <button type="button" aria-label="Đóng tìm kiếm" onClick={onClose}
        className="absolute inset-0 bg-black/20 backdrop-blur-sm animate-in fade-in duration-200 dark:bg-black/50" />
      <div className="relative mx-auto max-w-xl rounded-b-[28px] bg-[var(--ui-canvas)]/95 px-4 pb-5 pt-[max(env(safe-area-inset-top),0.75rem)] shadow-[0_24px_60px_-20px_rgb(15_23_42/0.35)] backdrop-blur-xl animate-in fade-in slide-in-from-top-4 duration-200 sm:mt-4 sm:rounded-[28px]">
        <form role="search" className="flex items-center gap-3 pt-2" onSubmit={e => { e.preventDefault(); go(query); }}>
          <label htmlFor="overlay-search" className="sr-only">Tìm kiếm</label>
          <div className="flex h-12 min-w-0 flex-1 items-center gap-2.5 rounded-full bg-ink/[0.06] pl-4 pr-1.5 ring-primary/40 transition focus-within:bg-panel focus-within:ring-2 dark:bg-white/[0.08]">
            <Search className="h-[18px] w-[18px] shrink-0 text-muted" aria-hidden="true" />
            <input ref={inputRef} id="overlay-search" type="search" enterKeyHint="search" autoComplete="off" value={query}
              onChange={e => setQuery(e.target.value)} placeholder="Tìm bài viết, thuật ngữ, chủ đề"
              className="min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden" />
            {query && (
              <button type="button" onClick={() => { setQuery(''); inputRef.current?.focus(); }} aria-label="Xoá nội dung"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink/15 text-panel dark:bg-white/25"><X className="h-3.5 w-3.5" /></button>
            )}
            <button type="submit" aria-label="Tìm" disabled={!query.trim()}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-white transition disabled:opacity-0">
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
          <button type="button" onClick={onClose} className="shrink-0 text-[15px] font-medium text-primary">Huỷ</button>
        </form>

        {recent.length > 0 && (
          <section className="mt-5">
            <div className="mb-1 flex items-center justify-between px-1">
              <h2 className="text-[13px] font-semibold text-muted">Tìm gần đây</h2>
              <button type="button" onClick={clearRecent} className="text-[13px] text-primary">Xoá</button>
            </div>
            <ul>
              {recent.map(r => (
                <li key={r}>
                  <button type="button" onClick={() => go(r)} className="flex w-full items-center gap-3 rounded-xl px-1 py-2.5 text-left text-[15px] text-ink active:bg-ink/[0.05]">
                    <Clock className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" /><span className="truncate">{r}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="mt-5">
          <h2 className="mb-2.5 px-1 text-[13px] font-semibold text-muted">Khám phá nhanh</h2>
          <div className="grid grid-cols-2 gap-2">
            {SHORTCUTS.map(s => (
              <Link key={s.href} href={s.href} onClick={onClose}
                className="flex items-center gap-2.5 rounded-2xl bg-ink/[0.04] px-3.5 py-3 text-[15px] font-medium text-ink transition active:scale-[0.98] dark:bg-white/[0.06]">
                <s.icon className="h-[18px] w-[18px] text-primary" aria-hidden="true" /> {s.label}
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>,
    document.body,
  );
}
