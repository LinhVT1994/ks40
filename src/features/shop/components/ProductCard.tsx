import Link from 'next/link';
import { ArrowRight, Package, Sparkles, Users } from 'lucide-react';
import Avatar from '@/components/shared/Avatar';
import { formatVnd } from '@/features/consultations/lib/payment';
import { categoryTint } from '../lib/product';
import type { ProductCard as Card } from '../actions/products';
import { cn } from '@/lib/utils';

export const priceText = (price: number) => (price > 0 ? formatVnd(price) : 'Miễn phí');

/** The price line of a card: "Từ …" when there is a Full tier. */
const cardPrice = (p: Card) => (p.fullPrice ? (p.price > 0 ? `Từ ${formatVnd(p.price)}` : 'Miễn phí · có Full') : priceText(p.price));

/** Cover image, or a quiet placeholder with the category name. */
export function ProductCover({ src, label, className = '' }: { src: string | null; label: string; className?: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- seller-uploaded cover (local or storage URL)
    <img src={src} alt="" className={`w-full h-full object-cover ${className}`} />
  ) : (
    <div className={`w-full h-full flex flex-col items-center justify-center gap-1.5 text-primary ${className}`}>
      <Package className="w-8 h-8 opacity-60" strokeWidth={1.5} />
      <span className="text-[11px] font-semibold opacity-70">{label}</span>
    </div>
  );
}

/** The cover inside a tinted frame, so covers of any background sit well on the page. */
function CoverFrame({ p, className, children }: { p: Card; className?: string; children?: React.ReactNode }) {
  return (
    <div className={cn('relative bg-gradient-to-br p-2.5', categoryTint(p.categoryColor), className)}>
      <div className="relative h-full w-full overflow-hidden rounded-xl bg-white/70 dark:bg-zinc-900/40 ring-1 ring-black/[0.04] dark:ring-white/[0.06] shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <ProductCover src={p.coverImage} label={p.categoryLabel} className="absolute inset-0 transition-transform duration-500 ease-out group-hover:scale-[1.03]" />
      </div>
      {children}
    </div>
  );
}

function Badges({ p }: { p: Card }) {
  if (!p.isNew && !p.fullPrice) return null;
  return (
    <div className="absolute left-4 top-4 flex gap-1.5">
      {p.isNew && <span className="inline-flex items-center gap-1 rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white shadow-sm"><Sparkles className="w-3 h-3" /> Mới</span>}
      {p.fullPrice !== null && <span className="rounded-full bg-white/90 dark:bg-zinc-900/80 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-zinc-700 dark:text-slate-200 shadow-sm backdrop-blur">Có bản Full</span>}
    </div>
  );
}

export default function ProductCard({ p, showSeller = true }: { p: Card; showSeller?: boolean }) {
  return (
    <Link href={`/shop/${p.slug}`}
      className="group flex flex-col overflow-hidden rounded-2xl border border-card-line bg-surface dark:bg-white/[0.02] transition-all duration-300 hover:-translate-y-1 hover:border-primary/30 hover:shadow-[0_12px_32px_-12px_rgba(120,60,30,0.25)] dark:hover:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.6)]">
      <CoverFrame p={p} className="aspect-[16/10]"><Badges p={p} /></CoverFrame>
      <div className="flex flex-1 flex-col px-4 pb-4 pt-3.5">
        <span className="text-[10px] font-bold uppercase tracking-wider text-primary">{p.categoryLabel}</span>
        <h3 className="mt-1 text-[15px] font-semibold leading-snug text-zinc-800 dark:text-white line-clamp-2 group-hover:text-primary transition-colors">{p.title}</h3>
        <p className="mt-1.5 text-xs text-zinc-500 leading-relaxed line-clamp-2">{p.summary}</p>
        <div className="mt-auto pt-4"><div className="flex items-end justify-between gap-3 border-t border-dashed border-zinc-200/80 dark:border-white/5 pt-3.5">
          <div className="min-w-0 space-y-1">
            {showSeller && (
              <span className="flex min-w-0 items-center gap-1.5 text-xs text-zinc-600 dark:text-slate-300">
                <Avatar src={p.seller.image} name={p.seller.name} size={20} className="shrink-0" />
                <span className="truncate">{p.seller.name}</span>
              </span>
            )}
            {p.sales > 0 && <span className="flex items-center gap-1 text-[11px] text-zinc-500"><Users className="w-3 h-3" /> {p.sales} lượt mua</span>}
          </div>
          <span className={`shrink-0 text-sm font-bold tabular-nums ${p.price > 0 ? 'text-zinc-800 dark:text-white' : 'text-emerald-700 dark:text-emerald-400'}`}>{cardPrice(p)}</span>
        </div></div>
      </div>
    </Link>
  );
}

/** A large card for the product at the top of the shop. */
export function FeaturedProduct({ p }: { p: Card }) {
  return (
    <Link href={`/shop/${p.slug}`}
      className="group grid overflow-hidden rounded-3xl border border-card-line bg-surface dark:bg-white/[0.02] transition-all duration-300 hover:border-primary/30 hover:shadow-[0_20px_48px_-20px_rgba(120,60,30,0.3)] dark:hover:shadow-[0_20px_48px_-20px_rgba(0,0,0,0.7)] md:grid-cols-[1.15fr_1fr]">
      <CoverFrame p={p} className="aspect-[16/10] p-3 md:p-4"><Badges p={p} /></CoverFrame>
      <div className="flex flex-col p-6 md:p-8">
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-primary">
          <Sparkles className="w-3 h-3" /> Nổi bật · {p.categoryLabel}
        </span>
        <h2 className="mt-4 text-2xl md:text-[28px] font-display font-bold leading-tight tracking-tight text-zinc-800 dark:text-white group-hover:text-primary transition-colors">{p.title}</h2>
        <p className="mt-3 text-sm leading-relaxed text-zinc-600 dark:text-slate-300 line-clamp-4">{p.summary}</p>
        <span className="mt-5 flex items-center gap-2 text-sm text-zinc-600 dark:text-slate-300">
          <Avatar src={p.seller.image} name={p.seller.name} size={28} /> <span>bởi <strong className="font-semibold">{p.seller.name}</strong></span>
          {p.sales > 0 && <span className="text-zinc-400">· {p.sales} lượt mua</span>}
        </span>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-4 pt-8">
          <span className={`text-2xl font-bold tabular-nums ${p.price > 0 ? 'text-zinc-800 dark:text-white' : 'text-emerald-700 dark:text-emerald-400'}`}>{cardPrice(p)}</span>
          <span className="ui-button">Xem chi tiết <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" /></span>
        </div>
      </div>
    </Link>
  );
}
