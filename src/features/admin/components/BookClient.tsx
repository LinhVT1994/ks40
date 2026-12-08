'use client';

import Image from 'next/image';
import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus, Search, Settings2, Trash2, BookOpen, Lock, Users, Globe } from 'lucide-react';
import { deleteBookAction, type BookSummary } from '@/features/admin/actions/book';
import DesignedPage from '@/features/books/design/DesignedPage';
import { BOOK_FORMATS } from './BookFormatPicker';

const AUDIENCE: Record<string, { label: string; icon: typeof Globe }> = {
  PUBLIC: { label: 'Công khai', icon: Globe },
  MEMBERS: { label: 'Thành viên', icon: Users },
  PREMIUM: { label: 'Premium', icon: Lock },
};

/** Soft cover colours for a book with neither a cover nor a first page, picked from its title. */
const SWATCHES = ['#D7845F', '#CDCBDD', '#BCD3CA', '#8C87C9', '#EECBB6', '#6E9F8D', '#E8D9B5'];
const swatch = (s: string) => SWATCHES[[...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % SWATCHES.length];

const FILTERS = [
  { id: 'all', label: 'Tất cả' },
  { id: 'published', label: 'Đã đăng' },
  { id: 'draft', label: 'Nháp' },
] as const;
type Filter = (typeof FILTERS)[number]['id'];

function edited(d: Date): string {
  const days = Math.round((Date.now() - new Date(d).getTime()) / 86_400_000);
  if (days < 1) return 'sửa hôm nay';
  if (days < 2) return 'sửa hôm qua';
  if (days < 30) return `sửa ${days} ngày trước`;
  return `sửa ${new Intl.DateTimeFormat('vi-VN').format(new Date(d))}`;
}

export default function BookClient({ books }: { books: BookSummary[] }) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const count = (f: Filter) => books.filter(b => f === 'all' || (f === 'published') === b.published).length;
  const q = query.trim().toLowerCase();
  const shown = books.filter(b => (filter === 'all' || (filter === 'published') === b.published) && (!q || b.title.toLowerCase().includes(q)));

  const remove = (book: BookSummary) => {
    if (!confirm(`Xoá sách “${book.title}”? Mọi chương của sách sẽ bị xoá theo.`)) return;
    setDeletingId(book.id);
    startTransition(async () => {
      await deleteBookAction(book.id);
      router.refresh();
      setDeletingId(null);
    });
  };

  return (
    <div className="space-y-7">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Tìm sách…" aria-label="Tìm sách"
            className="w-full rounded-xl border border-zinc-200 bg-white py-2 pl-9 pr-3 text-sm outline-none transition placeholder:text-zinc-400 focus:border-primary/40 focus:ring-2 focus:ring-primary/15 dark:border-white/10 dark:bg-white/5 dark:text-white" />
        </div>
        <div role="tablist" aria-label="Lọc sách" className="flex gap-1 rounded-xl bg-zinc-100 p-1 dark:bg-white/5">
          {FILTERS.map(f => (
            <button key={f.id} role="tab" aria-selected={filter === f.id} onClick={() => setFilter(f.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${filter === f.id
                ? 'bg-white text-zinc-900 shadow-sm dark:bg-white/10 dark:text-white'
                : 'text-zinc-500 hover:text-zinc-800 dark:text-slate-400 dark:hover:text-white'}`}>
              {f.label} <span className="ml-0.5 font-normal tabular-nums text-zinc-400">{count(f.id)}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-x-5 gap-y-9 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
        {filter !== 'published' && !q && (
          <Link href="/admin/books/create"
            className="group flex aspect-[3/4] flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-zinc-200 text-zinc-500 transition hover:border-primary/50 hover:bg-primary/[0.03] hover:text-primary dark:border-white/10 dark:text-slate-400">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-zinc-100 transition group-hover:bg-primary group-hover:text-white dark:bg-white/5">
              <Plus className="h-5 w-5" />
            </span>
            <span className="text-sm font-semibold">Tạo sách mới</span>
          </Link>
        )}

        {shown.map(book => {
          const format = BOOK_FORMATS.find(f => f.id === book.format) ?? BOOK_FORMATS[0];
          const audience = AUDIENCE[book.audience] ?? AUDIENCE.PUBLIC;
          return (
            <article key={book.id} className={`group relative min-w-0 transition-opacity ${deletingId === book.id ? 'pointer-events-none opacity-40' : ''}`}>
              <Link href={`/admin/books/${book.id}/chapters`} aria-label={`Mở “${book.title}”`}
                className="relative block aspect-[3/4] overflow-hidden rounded-xl bg-white shadow-[0_1px_2px_rgba(0,0,0,0.06),0_10px_28px_-14px_rgba(0,0,0,0.35)] ring-1 ring-black/[0.06] transition duration-300 group-hover:-translate-y-1 group-hover:shadow-[0_2px_4px_rgba(0,0,0,0.06),0_18px_36px_-14px_rgba(0,0,0,0.4)] dark:ring-white/10">
                {book.cover ? (
                  <Image src={book.cover} alt="" fill sizes="(max-width: 640px) 50vw, 260px" className="object-cover" />
                ) : book.firstPage ? (
                  <DesignedPage page={book.firstPage} className="pointer-events-none w-full select-none" />
                ) : (
                  <div className="flex h-full flex-col justify-end gap-3 p-4 pt-12" style={{ background: swatch(book.title) }}>
                    <p className="font-display text-lg font-semibold leading-snug text-black/80 line-clamp-4">{book.title}</p>
                    <format.icon className="h-4 w-4 text-black/40" strokeWidth={1.8} />
                  </div>
                )}
                <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-2 bg-gradient-to-r from-black/15 via-black/5 to-transparent" />
                <span className={`absolute left-2.5 top-2.5 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold shadow-sm backdrop-blur-md ${book.published
                  ? 'bg-white/90 text-emerald-700'
                  : 'bg-zinc-900/75 text-white'}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${book.published ? 'bg-emerald-500' : 'bg-zinc-300'}`} />
                  {book.published ? 'Đã đăng' : 'Nháp'}
                </span>
                <span className="absolute inset-x-0 bottom-0 flex translate-y-2 items-center justify-center bg-gradient-to-t from-black/55 to-transparent pb-3 pt-10 opacity-0 transition duration-300 group-hover:translate-y-0 group-hover:opacity-100">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-zinc-900 shadow">
                    <BookOpen className="h-3.5 w-3.5" /> Mở các chương
                  </span>
                </span>
              </Link>
              <div className="absolute right-2 top-2 flex gap-1 transition sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                <Link href={`/admin/books/${book.id}/edit`} title="Thông tin sách" aria-label={`Thông tin sách “${book.title}”`}
                  className="rounded-lg bg-white/90 p-1.5 text-zinc-600 shadow-sm backdrop-blur-md transition hover:bg-white hover:text-zinc-900">
                  <Settings2 className="h-4 w-4" />
                </Link>
                <button type="button" onClick={() => remove(book)} title="Xoá sách" aria-label={`Xoá sách “${book.title}”`}
                  className="rounded-lg bg-white/90 p-1.5 text-zinc-600 shadow-sm backdrop-blur-md transition hover:bg-white hover:text-rose-600">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-3">
                <div className="min-w-0">
                  <h3 className="line-clamp-2 text-[15px] font-semibold leading-snug text-zinc-900 dark:text-white" title={book.title}>
                    <Link href={`/admin/books/${book.id}/chapters`} className="hover:text-primary">{book.title}</Link>
                  </h3>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-500 dark:text-slate-400">
                    <format.icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                    <span className="truncate">{format.label} · {book._count.chapters} chương</span>
                  </p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-400 dark:text-slate-500">
                    <audience.icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                    <span className="truncate">{audience.label} · {edited(book.updatedAt)}</span>
                  </p>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {shown.length === 0 && (books.length > 0 || filter === 'published') && (
        <p className="py-10 text-center text-sm text-zinc-500">
          {q ? <>Không có sách nào khớp “{query.trim()}”.</> : 'Không có sách nào ở mục này.'}
        </p>
      )}
    </div>
  );
}
