import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { Search } from 'lucide-react';
import { auth } from '@/auth';
import { getArticlesAction } from '@/features/articles/actions/article';
import { getShopProductsAction } from '@/features/shop/actions/products';
import { getAuthors } from '@/features/member/server/authors';
import SearchResults from '@/features/member/components/SearchResults';
import ProductCard from '@/features/shop/components/ProductCard';
import AuthorFollowButton from '@/features/member/components/AuthorFollowButton';
import { cn } from '@/lib/utils';

type Kind = 'all' | 'articles' | 'authors' | 'products';
const KINDS: { id: Kind; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'articles', label: 'Bài viết' },
  { id: 'authors', label: 'Cộng đồng' },
  { id: 'products', label: 'Sản phẩm' },
];

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ q?: string; tag?: string }> }): Promise<Metadata> {
  const { q, tag } = await searchParams;
  const query = q?.trim() || tag?.trim() || '';
  return {
    title: query ? `Kết quả cho "${query}"` : 'Tìm kiếm',
    robots: { index: false, follow: true },
  };
}

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string; tag?: string; type?: string }> }) {
  const [{ q, tag, type }, session] = await Promise.all([searchParams, auth()]);
  const query = q?.trim() ?? '';
  const tagSlug = tag?.trim() ?? '';
  const kind: Kind = KINDS.some(k => k.id === type) ? (type as Kind) : 'all';
  const viewerId = session?.user?.id;
  // Authors and products only match free text; a tag filter is about articles.
  const textSearch = query.length >= 2 && !tagSlug;

  const [{ articles, total }, { authors, total: authorTotal }, products] = await Promise.all([
    (query || tagSlug) ? getArticlesAction({ search: query, tag: tagSlug, limit: 20 }) : Promise.resolve({ articles: [], total: 0 }),
    textSearch ? getAuthors({ q: query, viewerId }) : Promise.resolve({ authors: [], total: 0 }),
    textSearch ? getShopProductsAction({ q: query }) : Promise.resolve([]),
  ]);
  const counts: Record<Kind, number> = { all: total + authorTotal + products.length, articles: total, authors: authorTotal, products: products.length };
  const show = (k: Exclude<Kind, 'all'>) => (kind === 'all' || kind === k) && counts[k] > 0;
  const href = (k: Kind) => {
    const p = new URLSearchParams({ ...(query && { q: query }), ...(tagSlug && { tag: tagSlug }), ...(k !== 'all' && { type: k }) });
    return `/search?${p}`;
  };
  const summary = [total > 0 && `${total} bài viết`, authorTotal > 0 && `${authorTotal} thành viên`, products.length > 0 && `${products.length} sản phẩm`].filter(Boolean).join(' · ');

  return (
    <div className="mx-auto w-full max-w-[960px] px-4 pb-16 pt-10 md:px-8 animate-in fade-in duration-500">
      <form action="/search" className="ui-shop-search !h-14 !w-full !px-5">
        {tagSlug && <input type="hidden" name="tag" value={tagSlug} />}
        <Search className="pointer-events-none h-5 w-5 shrink-0 text-muted" />
        <input name="q" defaultValue={query} placeholder="Tìm bài viết, thành viên, sản phẩm" aria-label="Tìm kiếm" autoFocus={!query && !tagSlug}
          className="min-w-0 flex-1 bg-transparent text-[17px] text-ink outline-none placeholder:text-muted" />
      </form>

      {(query || tagSlug) && (
        <div className="mt-8">
          <h1 className="text-[2rem] font-semibold leading-tight tracking-[-0.03em] text-ink">
            {tagSlug && query ? <>“{query}” trong #{tagSlug}</> : tagSlug ? <>Bài viết với thẻ #{tagSlug}</> : <>Kết quả cho “{query}”</>}
          </h1>
          <p className="mt-1.5 text-[15px] text-muted">{summary || 'Không tìm thấy kết quả nào'}</p>

          {textSearch && counts.all > 0 && (
            <nav className="ui-segmented mt-5" aria-label="Loại kết quả">
              {KINDS.filter(k => k.id === 'all' || counts[k.id] > 0).map(k => (
                <Link key={k.id} href={href(k.id)} scroll={false} aria-current={kind === k.id ? 'page' : undefined}>
                  {k.label}{k.id !== 'all' && <span className="tabular-nums text-muted">{counts[k.id]}</span>}
                </Link>
              ))}
            </nav>
          )}
        </div>
      )}

      {show('authors') && (
        <section className="mt-10" aria-labelledby="sr-authors">
          <div className="ui-section-head"><h2 id="sr-authors">Cộng đồng</h2>{kind === 'all' && <Link href={`/authors?q=${encodeURIComponent(query)}`}>Xem tất cả ›</Link>}</div>
          <ul className="ui-glass rounded-3xl p-1.5">
            {(kind === 'all' ? authors.slice(0, 3) : authors).map(a => (
              <li key={a.id} className="relative flex items-center gap-3.5 rounded-[1.125rem] px-3 py-2.5 transition-colors hover:bg-ink/[0.04]">
                <Link href={`/@${a.username ?? a.id}`} className="absolute inset-0 rounded-[inherit]" aria-label={a.name} />
                <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-full bg-ink/[0.06]">
                  {a.image ? <Image src={a.image} alt="" fill unoptimized sizes="44px" className="object-cover" />
                    : <span className="flex h-full w-full items-center justify-center font-semibold text-muted">{a.name[0]}</span>}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-medium text-ink">{a.name}</p>
                  <p className="truncate text-[13px] text-muted">{a.username && `@${a.username} · `}{a.articles} bài viết · {a.followers} người theo dõi</p>
                </div>
                {viewerId !== a.id && <div className="relative z-[1]"><AuthorFollowButton authorId={a.id} initialFollowing={a.isFollowing} signedIn={!!viewerId} /></div>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {show('products') && (
        <section className="mt-10" aria-labelledby="sr-products">
          <div className="ui-section-head"><h2 id="sr-products">Sản phẩm</h2>{kind === 'all' && <Link href={`/shop?q=${encodeURIComponent(query)}`}>Xem tất cả ›</Link>}</div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {(kind === 'all' ? products.slice(0, 3) : products).map(p => <ProductCard key={p.id} p={p} />)}
          </div>
        </section>
      )}

      {(kind === 'all' || kind === 'articles') && (total > 0 || counts.all === 0) && (
        <section className={cn(counts.all > 0 && 'mt-10')} aria-labelledby="sr-articles">
          {total > 0 && (authorTotal > 0 || products.length > 0) && <div className="ui-section-head"><h2 id="sr-articles">Bài viết</h2></div>}
          <SearchResults articles={articles} query={query} tag={tagSlug} />
        </section>
      )}
    </div>
  );
}
