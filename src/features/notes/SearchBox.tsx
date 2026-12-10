'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Search, X } from 'lucide-react';

/** The filters besides the search, and whether there is one: what restarts the search box. */
export function searchKey(params: URLSearchParams): string {
  const rest = new URLSearchParams(params.toString());
  const has = rest.has('q');
  rest.delete('q');
  return `${rest.toString()}|${has}`;
}

/** The notebook's search: written into the address a moment after the last key, the other filters kept. */
export function SearchBox({ at, className = 'hidden sm:flex' }: { at: (path: string) => string; className?: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const [text, setText] = useState(params.get('q') ?? '');
  useEffect(() => {
    if (text.trim() === (params.get('q') ?? '')) return;
    const t = setTimeout(() => {
      const next = new URLSearchParams(params.toString());
      if (text.trim()) next.set('q', text.trim()); else next.delete('q');
      const qs = next.toString();
      router.replace(at(qs ? `/?${qs}` : '/'), { scroll: false });
    }, 300);
    return () => clearTimeout(t);
  }, [text, params, router, at]);
  return (
    <label className={`ui-admin-search notes-search ${className}`}>
      <Search className="h-4 w-4 shrink-0" />
      <input value={text} onChange={e => setText(e.target.value)} placeholder="Tìm trong sổ…" aria-label="Tìm trong sổ note" autoFocus={!!text} />
      {text && <button type="button" onClick={() => setText('')} aria-label="Xoá tìm kiếm" className="text-muted hover:text-ink"><X className="h-3.5 w-3.5" /></button>}
    </label>
  );
}
