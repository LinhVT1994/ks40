'use client';

import { useState, useEffect, useRef } from 'react';
import { Search, X, ArrowRight } from 'lucide-react';
import { useRouter } from 'next/navigation';

export default function WelcomeSection({ name }: { name?: string }) {
  const router = useRouter();
  const [today, setToday] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setToday(new Intl.DateTimeFormat('vi-VN', {
      weekday: 'long', day: 'numeric', month: 'long',
    }).format(new Date()));
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) router.push(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
  };

  return (
    <section className="ui-welcome">
      <p className="ui-welcome-hello">{today || ' '}</p>
      <h1>Xin chào{name ? `, ${name}` : ''}.</h1>
      <p className="ui-dek">Kiến thức nghề. Viết rõ ràng.</p>
      <form onSubmit={handleSearch} role="search">
        <label htmlFor="welcome-search" className="sr-only">Tìm kiếm kiến thức</label>
        <div className="ui-welcome-search">
          <Search className="h-[18px] w-[18px] shrink-0 text-muted" />
          <input ref={inputRef} id="welcome-search" type="search" value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)} placeholder="Tìm bài viết, thuật ngữ, chủ đề"
            className="min-w-0 flex-1 bg-transparent py-2 text-ink outline-none placeholder:text-muted" />
          {searchQuery && <button type="button" aria-label="Xóa từ khóa" onClick={() => { setSearchQuery(''); inputRef.current?.focus(); }} className="rounded-full p-1.5 text-muted hover:bg-panel-soft"><X className="h-4 w-4" /></button>}
          <button type="submit" aria-label="Tìm kiếm" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand text-white transition-colors hover:bg-brand-hover"><ArrowRight className="h-4 w-4" /></button>
        </div>
      </form>
    </section>
  );
}
