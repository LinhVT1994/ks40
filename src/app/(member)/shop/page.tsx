import Link from 'next/link';
import type { Metadata } from 'next';
import { Search, Store } from 'lucide-react';
import { auth } from '@/auth';
import { SITE_URL } from '@/lib/seo';
import { getShopProductsAction } from '@/features/shop/actions/products';
import ProductCard from '@/features/shop/components/ProductCard';
import { CATEGORIES } from '@/features/shop/lib/product';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Cửa hàng',
  description: 'MCP server, plugin, template và công cụ do các tác giả trên Lenote phát triển.',
  alternates: { canonical: '/shop' },
  openGraph: { title: 'Cửa hàng Lenote', description: 'MCP server, plugin, template và công cụ do các tác giả phát triển.', url: `${SITE_URL}/shop` },
};

export default async function ShopPage({ searchParams }: { searchParams: Promise<{ q?: string; category?: string }> }) {
  const [{ q = '', category = '' }, session] = await Promise.all([searchParams, auth()]);
  const products = await getShopProductsAction({ q, category });
  const href = (c: string) => `/shop?${new URLSearchParams({ ...(q && { q }), ...(c && { category: c }) })}`;

  return (
    <div className="mx-auto px-4 md:px-8 py-10 w-full max-w-[1200px] animate-in fade-in duration-500">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="ui-eyebrow mb-4">Cửa hàng</p>
          <h1 className="text-3xl font-display font-bold text-zinc-800 dark:text-white tracking-tight">Công cụ cho người làm nghề</h1>
          <p className="text-zinc-500 mt-2 text-sm leading-relaxed max-w-xl">MCP server, plugin, template và script do các tác giả trên Lenote xây dựng. Mua một lần, tải về và dùng ngay.</p>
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
          {[{ id: '', label: 'Tất cả' }, ...CATEGORIES].map(c => (
            <Link key={c.id} href={href(c.id)} scroll={false} aria-current={category === c.id ? 'page' : undefined}
              className={cn('h-8 px-3 inline-flex items-center rounded-full border text-xs font-semibold transition-colors',
                category === c.id ? 'border-primary bg-primary/10 text-primary' : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-slate-300 hover:border-primary/40')}>
              {c.label}
            </Link>
          ))}
        </nav>
      </div>

      {products.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-zinc-300 dark:border-white/10 py-16 text-center">
          <p className="text-sm text-zinc-500">{q || category ? 'Không có sản phẩm nào khớp với bộ lọc.' : 'Cửa hàng chưa có sản phẩm nào. Quay lại sau nhé!'}</p>
        </div>
      ) : (
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {products.map(p => <ProductCard key={p.id} p={p} />)}
        </div>
      )}
    </div>
  );
}
