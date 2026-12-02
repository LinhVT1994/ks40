import Link from 'next/link';
import { Package } from 'lucide-react';
import Avatar from '@/components/shared/Avatar';
import { formatVnd } from '@/features/consultations/lib/payment';
import { categoryLabel } from '../lib/product';
import type { ProductCard as Card } from '../actions/products';

export const priceText = (price: number) => (price > 0 ? formatVnd(price) : 'Miễn phí');

/** Cover image, or a quiet placeholder with the category. */
export function ProductCover({ src, category, className = '' }: { src: string | null; category: string; className?: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- seller-uploaded cover (local or storage URL)
    <img src={src} alt="" className={`w-full h-full object-cover ${className}`} />
  ) : (
    <div className={`w-full h-full flex flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-primary/10 to-primary/[0.03] text-primary ${className}`}>
      <Package className="w-7 h-7 opacity-70" />
      <span className="text-[11px] font-semibold opacity-80">{categoryLabel(category)}</span>
    </div>
  );
}

export default function ProductCard({ p, showSeller = true }: { p: Card; showSeller?: boolean }) {
  return (
    <Link href={`/shop/${p.slug}`} className="group flex flex-col overflow-hidden rounded-2xl border border-card-line bg-surface dark:bg-white/[0.02] hover:border-primary/40 hover:-translate-y-0.5 transition-all">
      <div className="aspect-[16/9] overflow-hidden border-b border-card-line">
        <ProductCover src={p.coverImage} category={p.category} className="group-hover:scale-[1.02] transition-transform duration-300" />
      </div>
      <div className="flex flex-1 flex-col p-4">
        <span className="text-[10px] font-bold uppercase tracking-wider text-primary">{categoryLabel(p.category)}</span>
        <h3 className="mt-1 text-[15px] font-semibold leading-snug text-zinc-800 dark:text-white line-clamp-2">{p.title}</h3>
        <p className="mt-1.5 text-xs text-zinc-500 leading-relaxed line-clamp-2">{p.summary}</p>
        <div className="mt-auto pt-4 flex items-center justify-between gap-3">
          {showSeller ? (
            <span className="flex min-w-0 items-center gap-1.5 text-xs text-zinc-500">
              <Avatar src={p.seller.image} name={p.seller.name} size={20} className="shrink-0" />
              <span className="truncate">{p.seller.name}</span>
            </span>
          ) : <span className="text-xs text-zinc-500">{p.sales > 0 ? `${p.sales} lượt mua` : ''}</span>}
          <span className={`shrink-0 text-sm font-bold tabular-nums ${p.price > 0 ? 'text-zinc-800 dark:text-white' : 'text-emerald-700 dark:text-emerald-400'}`}>{p.fullPrice ? (p.price > 0 ? `Từ ${formatVnd(p.price)}` : 'Miễn phí · có Full') : priceText(p.price)}</span>
        </div>
      </div>
    </Link>
  );
}
