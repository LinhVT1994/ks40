import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { BookOpen, Layers, Lock, Search, Star } from 'lucide-react';
import { getBooksAction } from '@/features/member/actions/book';
import { getSiteFeatures } from '@/lib/features';
import EmptyState from '@/components/shared/EmptyState';
import { SITE_URL, ogCardUrl } from '@/lib/seo';

export const metadata: Metadata = {
  title: 'Sách',
  description: 'Sách và giáo trình nhiều chương trên Lenote, đọc theo thứ tự từ cơ bản đến nâng cao.',
  alternates: { canonical: '/books' },
  openGraph: { title: 'Sách trên Lenote', url: `${SITE_URL}/books`, images: [ogCardUrl({ title: 'Sách', topic: 'Sách', desc: 'Sách và giáo trình nhiều chương trên Lenote.' })] },
};

/** Stable 0–5 tint for books without a cover. */
function hueOf(key: string) {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return h % 6;
}

export default async function BooksPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  // Off unless an admin turns it on in Cài đặt → Tính năng.
  if (!(await getSiteFeatures()).books) notFound();

  const q = ((await searchParams).q ?? '').trim();
  const all = await getBooksAction();
  const needle = q.toLowerCase();
  const books = needle
    ? all.filter(b => b.title.toLowerCase().includes(needle) || (b.description ?? '').toLowerCase().includes(needle))
    : all;

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 pb-16 md:px-8 animate-in fade-in duration-500">
      <header className="ui-shop-head">
        <h1>Sách<span>.</span></h1>
        <p>Những cuốn sách nhiều chương, đọc lần lượt từ cơ bản đến nâng cao. Tiến độ đọc của bạn được lưu theo từng chương.</p>
      </header>

      <div className="ui-shop-filters">
        <form action="/books" className="ui-shop-search">
          <Search className="pointer-events-none h-4 w-4 shrink-0 text-muted" />
          <input name="q" defaultValue={q} placeholder="Tìm sách" aria-label="Tìm sách"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-muted" />
        </form>
      </div>

      {books.length === 0 ? (
        <EmptyState className="mt-10" art={q ? 'search' : 'articles'}
          title={q ? `Không tìm thấy sách nào với “${q}”` : 'Chưa có cuốn sách nào'}
          description={q ? 'Thử từ khoá khác.' : 'Sách mới sẽ xuất hiện ở đây khi được xuất bản.'}
          action={q ? <Link href="/books" className="ui-link text-[15px]">Xem tất cả sách ›</Link> : undefined} />
      ) : (
        <>
          <p className="mt-16 mb-6 text-sm text-muted">{q ? `${books.length} kết quả cho “${q}”` : `${books.length} cuốn sách`}</p>
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {books.map(b => (
              <li key={b.id}>
                <Link href={`/books/${b.slug}`} className="ui-glass-card group flex h-full flex-col rounded-3xl">
                  <div className="relative aspect-[16/9] overflow-hidden">
                    {b.cover ? (
                      <Image src={b.cover} alt="" fill unoptimized sizes="(max-width: 640px) 100vw, 380px"
                        className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]" />
                    ) : (
                      <div className="ui-thumb-fallback" data-hue={hueOf(b.slug)}>
                        <span className="inline-flex items-center gap-2"><BookOpen className="h-5 w-5" /> {b.title}</span>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col p-5">
                    {b.audience !== 'PUBLIC' && (
                      <p className="mb-1.5 inline-flex items-center gap-1 text-xs font-medium text-amber-600 dark:text-amber-400">
                        {b.audience === 'PREMIUM' ? <><Star className="h-3 w-3 fill-current" /> Premium</> : <><Lock className="h-3 w-3" /> Thành viên</>}
                      </p>
                    )}
                    <h2 className="text-[17px] font-semibold leading-snug tracking-tight text-ink line-clamp-2 transition-colors group-hover:text-primary">{b.title}</h2>
                    {b.description && <p className="mt-2 text-[15px] leading-snug text-muted line-clamp-2">{b.description}</p>}
                    <p className="mt-auto flex flex-wrap items-center gap-x-3 pt-4 text-[13px] text-muted">
                      <span className="font-medium text-ink/80">{b.author.name}</span>
                      <span className="inline-flex items-center gap-1"><Layers className="h-3.5 w-3.5" />{b._count.chapters} chương</span>
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
