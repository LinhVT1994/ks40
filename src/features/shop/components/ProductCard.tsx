import Link from 'next/link';
import { ArrowRight, Package, Sparkles, Users } from 'lucide-react';
import Avatar from '@/components/shared/Avatar';
import { formatVnd } from '@/features/consultations/lib/payment';
import { categoryTint } from '../lib/product';
import type { ProductCard as Card } from '../actions/products';
import { cn } from '@/lib/utils';

export const priceText = (price: number) => (price > 0 ? formatVnd(price) : 'Miễn phí');

/** The price line of a card: "Từ …" when there is a Full tier. */
export const cardPrice = (p: Pick<Card, 'price' | 'fullPrice'>) => (p.fullPrice ? (p.price > 0 ? `Từ ${formatVnd(p.price)}` : 'Miễn phí · có Full') : priceText(p.price));

/** "Dùng thử 7 ngày", under the price, for products that offer a trial. */
const Trial = ({ p, className }: { p: Card; className?: string }) => (p.trialDays
  ? <span className={cn('block font-medium text-emerald-700 dark:text-emerald-400', className)}>Dùng thử {p.trialDays} ngày</span> : null);

/** Cover image, or a quiet placeholder with the category name. */
export function ProductCover({ src, label, alt = '', className = '' }: { src: string | null; label: string; /** Empty where the product's name is right beside it. */ alt?: string; className?: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- seller-uploaded cover (local or storage URL)
    <img src={src} alt={alt} className={`w-full h-full object-cover ${className}`} />
  ) : (
    <div className={`w-full h-full flex flex-col items-center justify-center gap-1.5 text-primary ${className}`}>
      <Package className="w-8 h-8 opacity-60" strokeWidth={1.5} />
      <span className="text-[11px] font-semibold opacity-70">{label}</span>
    </div>
  );
}

/** The cover inside a tinted frame, so covers of any background sit well on the page. */
function CoverFrame({ p, className }: { p: Card; className?: string }) {
  return (
    <div className={cn('p-2', className)}>
      {/* One rounded tile, tinted with the category's colour behind covers that don't fill it. */}
      <div className={cn('relative h-full w-full overflow-hidden rounded-[1.25rem] bg-gradient-to-br ring-1 ring-inset ring-black/[0.04] dark:ring-white/[0.06]', categoryTint(p.categoryColor))}>
        <ProductCover src={p.coverImage} label={p.categoryLabel} className="absolute inset-0 transition-transform duration-500 ease-out group-hover:scale-[1.03]" />
      </div>
    </div>
  );
}

/** Beside the category, not on the cover: covers often carry text of their own. */
function Badges({ p }: { p: Card }) {
  if (!p.isNew && !p.fullPrice) return null;
  return (
    <div className="flex shrink-0 gap-1.5">
      {p.isNew && <span className="inline-flex items-center gap-1 rounded-full bg-brand px-2 py-0.5 text-[11px] font-semibold text-white"><Sparkles className="w-3 h-3" /> Mới</span>}
      {p.fullPrice !== null && <span className="rounded-full bg-zinc-900/[0.06] dark:bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-zinc-700 dark:text-slate-200">Có bản Full</span>}
    </div>
  );
}

export default function ProductCard({ p, showSeller = true }: { p: Card; showSeller?: boolean }) {
  return (
    <Link href={`/shop/${p.slug}`}
      className="ui-shop-card ui-shop-item group flex flex-col rounded-3xl">
      <CoverFrame p={p} className="aspect-[16/10]" />
      <div className="flex flex-1 flex-col px-5 pb-5 pt-3">
        <div className="flex min-h-5 items-center justify-between gap-2"><span className="ui-kicker truncate">{p.categoryLabel}</span><Badges p={p} /></div>
        <h3 className="mt-1 text-lg font-semibold leading-snug tracking-tight text-ink line-clamp-2">{p.title}</h3>
        <p className="mt-1.5 text-sm text-muted leading-relaxed line-clamp-2">{p.summary}</p>
        {showSeller && (
          <span className="mt-3 flex min-w-0 items-center gap-1.5 text-xs text-muted">
            <Avatar src={p.seller.image} name={p.seller.name} size={20} className="shrink-0" />
            <span className="truncate">{p.seller.name}</span>
            {p.sales > 0 && <span className="inline-flex shrink-0 items-center gap-1">· <Users className="w-3 h-3" /> {p.sales}</span>}
          </span>
        )}
        <div className="mt-auto flex items-center justify-between gap-3 pt-4">
          <span className={`text-[17px] font-semibold tabular-nums ${p.price > 0 ? 'text-ink' : 'text-emerald-700 dark:text-emerald-400'}`}>{cardPrice(p)}<Trial p={p} className="mt-0.5 text-xs" /></span>
          <span className="ui-link shrink-0 text-[15px]">Xem ›</span>
        </div>
      </div>
    </Link>
  );
}

/** A large card for the product at the top of the shop; `alone` when there is no other to stand out from. */
export function FeaturedProduct({ p, alone = false }: { p: Card; alone?: boolean }) {
  return (
    <Link href={`/shop/${p.slug}`}
      className="ui-shop-card group grid rounded-[1.75rem] md:grid-cols-[1.15fr_1fr]">
      <CoverFrame p={p} className="aspect-[16/10] p-3 md:p-4" />
      <div className="flex flex-col p-6 md:p-8">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2"><span className="ui-kicker !text-primary">{!alone && 'Nổi bật · '}{p.categoryLabel}</span><Badges p={p} /></div>
        <h2 className="mt-2 text-3xl md:text-[2.5rem] font-display font-semibold leading-[1.08] tracking-[-0.03em] text-ink">{p.title}</h2>
        <p className="mt-3 text-[17px] leading-relaxed text-muted line-clamp-4">{p.summary}</p>
        <span className="mt-5 flex items-center gap-2 text-sm text-zinc-600 dark:text-slate-300">
          <Avatar src={p.seller.image} name={p.seller.name} size={28} /> <span>bởi <strong className="font-semibold">{p.seller.name}</strong></span>
          {p.sales > 0 && <span className="text-zinc-400">· {p.sales} lượt mua</span>}
        </span>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-4 pt-8">
          <span className={`text-2xl font-bold tabular-nums ${p.price > 0 ? 'text-zinc-800 dark:text-white' : 'text-emerald-700 dark:text-emerald-400'}`}>{cardPrice(p)}<Trial p={p} className="mt-1 text-sm" /></span>
          <span className="ui-button">Xem chi tiết <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" /></span>
        </div>
      </div>
    </Link>
  );
}
