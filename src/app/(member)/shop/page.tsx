import { cache } from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { PackagePlus, Search, Store } from 'lucide-react';
import { auth } from '@/auth';
import { SITE_URL, ogCardUrl } from '@/lib/seo';
import { getShopProductsAction } from '@/features/shop/actions/products';
import ProductCard, { FeaturedProduct } from '@/features/shop/components/ProductCard';
import { getVisibleCategories } from '@/features/shop/server/categories';
import { cn } from '@/lib/utils';
import JsonLd from '@/components/shared/JsonLd';
import EmptyState from '@/components/shared/EmptyState';

type Props = { searchParams: Promise<{ q?: string; category?: string }> };

/** One lookup per request, shared by the metadata and the page. */
const loadProducts = cache((q: string, category: string) => getShopProductsAction({ q, category }));

const TITLE = 'Cửa hàng công cụ, plugin và template cho kỹ sư';
const DESCRIPTION = 'Plugin Revit, MCP server, template bản vẽ và script tự động hoá từ các tác giả trên Lenote. Mua một lần, tải về và dùng ngay, cập nhật miễn phí.';

/** Each category is a page of its own to search engines; a text search, or a category with nothing in it, is not. */
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { q = '', category = '' } = await searchParams;
  const cat = category ? (await getVisibleCategories()).find(c => c.slug === category) : undefined;
  const title = cat ? `${cat.label}: sản phẩm cho kỹ sư` : TITLE;
  const description = cat ? `Các sản phẩm ${cat.label} từ tác giả trên Lenote. Mua một lần, tải về và dùng ngay.` : DESCRIPTION;
  const path = cat ? `/shop?category=${cat.slug}` : '/shop';
  const empty = !!q || (!!category && (!cat || (await loadProducts('', category)).length === 0));
  return {
    title, description,
    keywords: cat ? [cat.label, `${cat.label} cho kỹ sư`, 'Lenote'] : ['plugin Revit', 'MCP server', 'template bản vẽ', 'script tự động hoá', 'add-in AutoCAD', 'công cụ cho kỹ sư'],
    alternates: { canonical: path },
    ...(empty && { robots: { index: false, follow: true } }),
    openGraph: { title: cat ? `${cat.label} | Cửa hàng Lenote` : 'Cửa hàng Lenote', description, url: `${SITE_URL}${path}`, images: [ogCardUrl({ title: cat?.label ?? 'Cửa hàng Lenote', topic: 'Cửa hàng', desc: 'Plugin, MCP server, template và script cho kỹ sư.' })] },
  };
}

export default async function ShopPage({ searchParams }: Props) {
  const [{ q = '', category = '' }, session] = await Promise.all([searchParams, auth()]);
  const [products, categories] = await Promise.all([loadProducts(q, category), getVisibleCategories()]);
  const filtered = !!(q || category);
  const categoryLabel = categories.find(c => c.slug === category)?.label;
  // Without filters, the best seller (newest on a tie) gets the large card at the top.
  const featured = filtered ? null : [...products].sort((a, b) => b.sales - a.sales)[0] ?? null;
  const rest = featured ? products.filter(p => p.id !== featured.id) : products;
  const href = (c: string) => `/shop?${new URLSearchParams({ ...(q && { q }), ...(c && { category: c }) })}`;

  return (
    <div className="mx-auto px-4 md:px-8 pb-16 w-full max-w-[1200px] animate-in fade-in duration-500">
      {!q && products.length > 0 && (
        <JsonLd data={{
          '@context': 'https://schema.org', '@type': 'ItemList', name: categoryLabel ?? 'Cửa hàng Lenote',
          itemListElement: products.map((p, i) => ({ '@type': 'ListItem', position: i + 1, name: p.title, url: `${SITE_URL}/shop/${p.slug}` })),
        }} />
      )}
      <header className="ui-shop-head">
        <h1>{categoryLabel ?? 'Cửa hàng'}<span>.</span></h1>
        <p>Công cụ, template và plugin từ các tác giả trên Lenote. Mua một lần, tải về và dùng ngay.</p>
        {session?.user?.canSell && (
          <Link href="/shop/manage" className="ui-link mt-3 inline-flex items-center gap-1.5 text-[15px]"><Store className="w-4 h-4" /> Cửa hàng của tôi ›</Link>
        )}
      </header>

      <div className="ui-shop-filters">
        <form action="/shop" className="ui-shop-search">
          {category && <input type="hidden" name="category" value={category} />}
          <Search className="pointer-events-none w-4 h-4 shrink-0 text-muted" />
          <input name="q" defaultValue={q} placeholder="Tìm sản phẩm" aria-label="Tìm sản phẩm"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-muted" />
        </form>
        <nav className="ui-shop-chips" aria-label="Danh mục">
          {[{ id: '', label: 'Tất cả' }, ...categories.map(c => ({ id: c.slug, label: c.label }))].map(c => (
            <Link key={c.id} href={href(c.id)} scroll={false} aria-current={category === c.id ? 'page' : undefined}
              className={category === c.id ? 'is-active' : undefined}>
              {c.label}
            </Link>
          ))}
        </nav>
      </div>

      {products.length === 0 ? (
        <EmptyState className="mt-10" art={filtered ? 'search' : 'shop'}
          title={filtered ? 'Không có sản phẩm nào khớp' : 'Cửa hàng đang được chuẩn bị'}
          description={filtered ? 'Thử từ khoá khác hoặc xem tất cả danh mục.' : 'Các thành viên đang đưa công cụ lên. Quay lại sau nhé!'}
          action={filtered ? <Link href="/shop" className="ui-pill ui-pill-glass">Xem tất cả sản phẩm</Link>
            : session?.user?.canSell ? <Link href="/shop/manage/new" className="ui-pill ui-pill-primary"><PackagePlus className="w-4 h-4" /> Đăng sản phẩm đầu tiên</Link> : undefined} />
      ) : (
        <>
          {featured && <div className="mt-10"><FeaturedProduct p={featured} alone={rest.length === 0} /></div>}
          {rest.length > 0 && (
            <>
              {featured && <div className="ui-section-head mt-14"><h2>Tất cả sản phẩm</h2></div>}
              <div className={cn('grid gap-5 sm:grid-cols-2 lg:grid-cols-3', !featured && 'mt-10')}>
                {rest.map(p => <ProductCard key={p.id} p={p} />)}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
