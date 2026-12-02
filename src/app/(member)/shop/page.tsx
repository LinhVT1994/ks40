import Link from 'next/link';
import type { Metadata } from 'next';
import { PackagePlus, Search, Store } from 'lucide-react';
import { auth } from '@/auth';
import { SITE_URL } from '@/lib/seo';
import { getShopProductsAction } from '@/features/shop/actions/products';
import ProductCard, { FeaturedProduct } from '@/features/shop/components/ProductCard';
import { getVisibleCategories } from '@/features/shop/server/categories';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Cửa hàng',
  description: 'Sản phẩm từ các tác giả trên Lenote. Mua một lần, tải về và dùng ngay.',
  alternates: { canonical: '/shop' },
  openGraph: { title: 'Cửa hàng Lenote', description: 'Sản phẩm từ các tác giả trên Lenote. Mua một lần, tải về và dùng ngay.', url: `${SITE_URL}/shop` },
};

export default async function ShopPage({ searchParams }: { searchParams: Promise<{ q?: string; category?: string }> }) {
  const [{ q = '', category = '' }, session] = await Promise.all([searchParams, auth()]);
  const [products, categories] = await Promise.all([getShopProductsAction({ q, category }), getVisibleCategories()]);
  const filtered = !!(q || category);
  // Without filters, the best seller (newest on a tie) gets the large card at the top.
  const featured = filtered ? null : [...products].sort((a, b) => b.sales - a.sales)[0] ?? null;
  const rest = featured ? products.filter(p => p.id !== featured.id) : products;
  const href = (c: string) => `/shop?${new URLSearchParams({ ...(q && { q }), ...(c && { category: c }) })}`;

  return (
    <div className="mx-auto px-4 md:px-8 py-10 w-full max-w-[1200px] animate-in fade-in duration-500">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="ui-eyebrow mb-4">Cửa hàng</p>
          <h1 className="text-3xl font-display font-bold text-zinc-800 dark:text-white tracking-tight">Cửa hàng Lenote</h1>
          <p className="text-zinc-500 mt-2 text-sm leading-relaxed max-w-xl">Sản phẩm từ các tác giả trên Lenote. Mua một lần, tải về và dùng ngay.</p>
        </div>
        {session?.user?.canSell && (
          <Link href="/shop/manage" className="ui-button ui-button-secondary"><Store className="w-4 h-4" /> Cửa hàng của tôi</Link>
        )}
      </div>

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <form action="/shop" className="relative w-full sm:w-72">
          {category && <input type="hidden" name="category" value={category} />}
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
          <input name="q" defaultValue={q} placeholder="Tìm sản phẩm…" aria-label="Tìm sản phẩm"
            className="w-full h-10 rounded-xl border border-zinc-300 dark:border-white/10 bg-surface dark:bg-white/[0.03] pl-9 pr-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15" />
        </form>
        <nav className="flex flex-wrap gap-1.5" aria-label="Danh mục">
          {[{ id: '', label: 'Tất cả' }, ...categories.map(c => ({ id: c.slug, label: c.label }))].map(c => (
            <Link key={c.id} href={href(c.id)} scroll={false} aria-current={category === c.id ? 'page' : undefined}
              className={cn('h-8 px-3 inline-flex items-center rounded-full border text-xs font-semibold transition-colors',
                category === c.id ? 'border-primary bg-primary/10 text-primary' : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-slate-300 hover:border-primary/40')}>
              {c.label}
            </Link>
          ))}
        </nav>
      </div>

      {products.length === 0 ? (
        <div className="mt-10 rounded-3xl border border-dashed border-zinc-300 dark:border-white/10 bg-gradient-to-br from-primary/[0.04] to-transparent px-6 py-16 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary"><PackagePlus className="h-6 w-6" /></span>
          <p className="mt-4 font-display text-lg font-semibold text-zinc-800 dark:text-white">{filtered ? 'Không có sản phẩm nào khớp' : 'Cửa hàng đang được chuẩn bị'}</p>
          <p className="mx-auto mt-1.5 max-w-sm text-sm text-zinc-500">{filtered ? 'Thử từ khóa khác hoặc xem tất cả danh mục.' : 'Các tác giả đang đưa công cụ lên. Quay lại sau nhé!'}</p>
          {filtered ? <Link href="/shop" className="ui-button ui-button-secondary mt-5">Xem tất cả sản phẩm</Link>
            : session?.user?.canSell && <Link href="/shop/manage/new" className="ui-button mt-5"><PackagePlus className="w-4 h-4" /> Đăng sản phẩm đầu tiên</Link>}
        </div>
      ) : (
        <>
          {featured && <div className="mt-8"><FeaturedProduct p={featured} /></div>}
          {rest.length > 0 && (
            <>
              {featured && <h2 className="mt-12 mb-4 text-sm font-semibold uppercase tracking-wider text-zinc-500">Tất cả sản phẩm</h2>}
              <div className={cn('grid gap-5 sm:grid-cols-2', !featured && 'mt-8', rest.length >= 3 && 'lg:grid-cols-3')}>
                {rest.map(p => <ProductCard key={p.id} p={p} />)}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
