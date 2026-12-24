import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowLeft, Download, ExternalLink, FileArchive, History, Lock } from 'lucide-react';
import Avatar from '@/components/shared/Avatar';
import MarkdownViewer from '@/components/shared/MarkdownViewer';
import { cache } from 'react';
import { SITE_URL, SITE_NAME } from '@/lib/seo';
import JsonLd from '@/components/shared/JsonLd';
import { getProductBySlugAction } from '@/features/shop/actions/products';
import BuyBox from '@/features/shop/components/BuyBox';
import { ProductCover } from '@/features/shop/components/ProductCard';
import { formatBytes, searchDescription, trialEnd } from '@/features/shop/lib/product';
import { formatVnd } from '@/features/consultations/lib/payment';

type Params = { params: Promise<{ slug: string }> };

/** One lookup per request, shared by the metadata and the page. */
const loadProduct = cache((slug: string) => getProductBySlugAction(slug));

const absolute = (src: string) => (src.startsWith('http') ? src : `${SITE_URL}${src}`);
/** The product's own card (name, price, cover), drawn at /og/product. `v` changes with the product, so apps that keep a copy fetch it again. */
const shareImage = (p: NonNullable<Awaited<ReturnType<typeof loadProduct>>>) =>
  `${SITE_URL}/og/product/${encodeURIComponent(p.slug)}?v=${Date.parse(p.updatedAt).toString(36)}`;

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const p = await loadProduct((await params).slug);
  if (!p) return { title: 'Không tìm thấy sản phẩm' };
  const image = shareImage(p);
  const fullTitle = `${p.title} | ${SITE_NAME}`;
  const description = searchDescription(p);
  return {
    title: `${p.title} – ${p.categoryLabel}`,
    description,
    keywords: [p.title, p.categoryLabel, `${p.title} tải về`, `mua ${p.title}`, p.seller.name ?? '', SITE_NAME].filter(Boolean),
    alternates: { canonical: `/shop/${p.slug}` },
    robots: p.onSale ? undefined : { index: false, follow: false },
    openGraph: { type: 'website', title: fullTitle, description, url: `${SITE_URL}/shop/${p.slug}`, images: [{ url: image, width: 1200, height: 630, alt: p.title }] },
    twitter: { card: 'summary_large_image', title: fullTitle, description, images: [image] },
  };
}

export default async function ProductPage({ params }: Params) {
  const p = await loadProduct((await params).slug);
  if (!p) notFound();
  const unlocked = p.access !== 'none';
  const trying = (p.trial?.state === 'ready' || p.trial?.state === 'active') && (p.files.length > 0 || p.hasGuide);
  const url = `${SITE_URL}/shop/${p.slug}`;
  const tiers: [string | null, number][] = p.fullPrice !== null ? [['Gói Thường', p.price], ['Gói Full', p.fullPrice]] : [[null, p.price]];
  const seller = { '@type': 'Person', name: p.seller.name, ...(p.seller.username && { url: `${SITE_URL}/@${p.seller.username}` }) };
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: p.title,
      description: p.summary,
      // The picture itself for Google, not the share card.
      image: p.coverImage ? absolute(p.coverImage) : shareImage(p),
      url,
      category: p.categoryLabel,
      brand: { '@type': 'Brand', name: p.seller.name },
      ...(p.version && { model: p.version }),
      // One offer per tier, each with its own name and price.
      offers: tiers.map(([name, price]) => ({
        '@type': 'Offer', ...(name && { name }), price, priceCurrency: 'VND', url, seller,
        availability: p.onSale ? 'https://schema.org/InStock' : 'https://schema.org/Discontinued',
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Trang chủ', item: SITE_URL },
        { '@type': 'ListItem', position: 2, name: 'Cửa hàng', item: `${SITE_URL}/shop` },
        { '@type': 'ListItem', position: 3, name: p.categoryLabel, item: `${SITE_URL}/shop?category=${p.category}` },
        { '@type': 'ListItem', position: 4, name: p.title, item: url },
      ],
    },
  ];

  // The same downloads and setup steps for buyers and for members trying the product.
  const fileList = p.files.length > 0 && (
    <ul className="divide-y divide-zinc-100 dark:divide-white/5 rounded-xl border border-zinc-200 dark:border-white/10">
      {p.files.map(f => (
        <li key={f.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
          <span className="flex min-w-0 items-center gap-2 text-sm"><FileArchive className="w-4 h-4 text-zinc-400 shrink-0" /> <span className="truncate font-medium">{f.name}</span> <span className="text-xs text-zinc-500 shrink-0">{formatBytes(f.size)}</span></span>
          <a href={`/api/download/product/${f.id}`} className="shrink-0 inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-brand text-white text-xs font-semibold"><Download className="w-3.5 h-3.5" /> Tải về</a>
        </li>
      ))}
    </ul>
  );
  const guide = p.installGuide && (
    <div>
      <h3 className="mb-2 text-sm font-semibold text-zinc-800 dark:text-white">Hướng dẫn cài đặt</h3>
      <MarkdownViewer content={p.installGuide} compact leftAlign variant="note" className="article-flow flow-small" underTitle />
    </div>
  );

  return (
    <div className="mx-auto px-4 md:px-8 pt-8 pb-16 w-full max-w-[1100px] animate-in fade-in duration-500">
      {p.onSale && <JsonLd data={jsonLd} />}
      <Link href="/shop" className="ui-link inline-flex items-center gap-1.5 text-sm"><ArrowLeft className="w-3.5 h-3.5" /> Cửa hàng</Link>

      {/* On a phone the price and buy buttons come right after the name; on a wide screen they are the right column. */}
      <div className="mt-5 grid grid-cols-[minmax(0,1fr)] items-start gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:grid-rows-[auto_1fr]">
          <div className="min-w-0">
            <span className="ui-kicker">{p.categoryLabel}{p.version && <span className="text-zinc-400"> · v{p.version.replace(/^v/i, '')}</span>}</span>
            <h1 className="mt-1.5 text-4xl md:text-5xl font-display font-semibold text-ink tracking-[-0.035em] leading-[1.05]">{p.title}</h1>
            <p className="mt-3 text-lg text-muted leading-relaxed">{p.summary}</p>
            <Link href={p.seller.username ? `/@${p.seller.username}` : '#'} className="mt-4 inline-flex items-center gap-2 text-sm text-zinc-600 dark:text-slate-300 hover:text-primary">
              <Avatar src={p.seller.image} name={p.seller.name} size={28} /> <span>bởi <strong className="font-semibold">{p.seller.name}</strong></span>
            </Link>
          </div>

        <aside className="lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <BuyBox p={p} />
        </aside>

        <div className="min-w-0 space-y-6">
          {p.coverImage && (
            <div className="aspect-[16/9] overflow-hidden rounded-[1.75rem] ui-glass">
              <ProductCover src={p.coverImage} label={p.categoryLabel} alt={`Ảnh bìa ${p.title}`} />
            </div>
          )}

          {unlocked && (
            <section id="library" className="ui-panel p-5 space-y-4 border-emerald-200 dark:border-emerald-500/20">
              <h2 className="text-base font-semibold text-zinc-800 dark:text-white">Sản phẩm của bạn{p.tier === 'STANDARD' && <span className="ml-2 text-xs font-medium text-zinc-500">gói Thường</span>}</h2>
              {p.hasNewerForFull && (
                <p className="rounded-lg bg-amber-50 dark:bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                  Đây là các file có lúc bạn mua. Bản cập nhật sau đó dành cho gói Full{p.upgradePrice !== null && <> — nâng cấp chỉ {p.upgradePrice > 0 ? formatVnd(p.upgradePrice) : 'miễn phí'} ở khung bên phải</>}.
                </p>
              )}
              {fileList}
              {p.privateLink && (
                <a href={p.privateLink} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 dark:border-white/10 px-3.5 py-2.5 text-sm hover:border-primary/40">
                  <span className="min-w-0"><span className="block text-[11px] text-zinc-500">Link riêng</span><span className="block truncate font-medium text-primary">{p.privateLink}</span></span>
                  <ExternalLink className="w-4 h-4 text-zinc-400 shrink-0" />
                </a>
              )}
              {!p.privateLink && p.hasPrivateLink && <p className="flex items-center gap-2 text-xs text-zinc-500"><Lock className="w-3.5 h-3.5" /> Link riêng dành cho gói Full.</p>}
              {guide}
            </section>
          )}

          {trying && (
            <section id="trial" className="ui-panel p-5 space-y-4 scroll-mt-24">
              <div>
                <h2 className="text-base font-semibold text-zinc-800 dark:text-white">Dùng thử {p.trialDays} ngày</h2>
                <p className="mt-1 text-sm text-zinc-500">
                  {p.trial!.endsAt ? <>Bạn đang dùng thử, đến {trialEnd(p.trial!.endsAt)}.</> : <>Tải về, cài đặt rồi đăng nhập Lenote trong sản phẩm. Thời gian thử tính từ lần chạy đầu tiên.</>}
                </p>
              </div>
              {fileList}
              {guide}
              {p.hasPrivateLink && <p className="flex items-center gap-2 text-xs text-zinc-500"><Lock className="w-3.5 h-3.5" /> Link riêng dành cho người mua{p.fullPrice ? ' gói Full' : ''}.</p>}
            </section>
          )}

          {p.description && (
            <section>
              <MarkdownViewer content={p.description} compact leftAlign variant="note" className="article-flow flow-small" underTitle />
            </section>
          )}

          {!unlocked && !trying && (p.files.length > 0 || p.hasGuide || p.hasPrivateLink) && (
            <section className="ui-panel p-5">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-800 dark:text-white"><Lock className="w-4 h-4 text-zinc-400" /> Bạn sẽ nhận được</h2>
              <ul className="mt-3 space-y-1.5 text-sm text-zinc-600 dark:text-slate-300">
                {p.files.map(f => <li key={f.id} className="flex items-center gap-2"><FileArchive className="w-4 h-4 text-zinc-400" /> {f.name} <span className="text-xs text-zinc-500">{formatBytes(f.size)}</span></li>)}
                {p.hasGuide && <li>• Hướng dẫn cài đặt chi tiết</li>}
                {p.hasPrivateLink && <li>• Link riêng cho người mua{p.fullPrice ? ' gói Full' : ''}</li>}
              </ul>
              {p.trialDays && p.trial?.state !== 'ended' && <p className="mt-3 text-xs text-zinc-500">Dùng thử miễn phí {p.trialDays} ngày: cài đặt rồi đăng nhập Lenote trong sản phẩm, thời gian thử bắt đầu từ lần chạy đầu tiên.</p>}
            </section>
          )}

          {p.releases.length > 0 && (
            <section id="releases" className="ui-panel p-5">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-800 dark:text-white"><History className="w-4 h-4 text-zinc-400" /> Lịch sử phiên bản</h2>
              <ol className="mt-4 space-y-5 border-l border-zinc-200 dark:border-white/10 pl-4">
                {p.releases.map((r, i) => (
                  <li key={r.id} className="relative">
                    <span className={`absolute -left-[21px] top-1.5 w-2.5 h-2.5 rounded-full border-2 border-white dark:border-zinc-900 ${i === 0 ? 'bg-brand' : 'bg-zinc-300 dark:bg-white/20'}`} />
                    <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                      <span className="font-semibold text-zinc-800 dark:text-white">v{r.version}</span>
                      {i === 0 && <span className="text-xs font-semibold text-primary">Mới nhất</span>}
                      <time dateTime={r.createdAt} className="text-xs text-zinc-500 tabular-nums">{new Date(r.createdAt).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' })}</time>
                    </p>
                    <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-zinc-600 dark:text-slate-300">{r.notes}</p>
                    {r.locked && <p className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-zinc-100 dark:bg-white/5 px-2 py-1 text-[11px] font-medium text-zinc-500"><Lock className="w-3 h-3" /> Dành cho gói Full</p>}
                    {r.files.length > 0 && (
                      <ul className="mt-2 flex flex-wrap gap-1.5">
                        {r.files.map(f => (
                          <li key={f.id}>
                            <a href={`/api/download/product/${f.id}`} className="inline-flex max-w-full items-center gap-1.5 h-7 px-2.5 rounded-md border border-zinc-200 dark:border-white/10 text-xs text-zinc-600 dark:text-slate-300 hover:border-primary/40 hover:text-primary">
                              <Download className="w-3 h-3 shrink-0" /> <span className="truncate">{f.name}</span> <span className="shrink-0 text-zinc-400">{formatBytes(f.size)}</span>
                            </a>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
