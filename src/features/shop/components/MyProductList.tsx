import Link from 'next/link';
import { ProductCover, priceText } from './ProductCard';
import { categoryLabel } from '../lib/product';
import type { MyProduct } from '../actions/products';
import { cn } from '@/lib/utils';

const STATUS = {
  PUBLISHED: ['Đang bán', 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400'],
  DRAFT: ['Bản nháp', 'bg-zinc-100 text-zinc-600 dark:bg-white/5'],
  HIDDEN: ['Bị ẩn', 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300'],
} as const;

/** A seller's own products, each linking to its editor. */
export default function MyProductList({ products }: { products: MyProduct[] }) {
  return (
    <ul className="ui-panel divide-y divide-zinc-100 dark:divide-white/5 overflow-hidden">
      {products.map(p => {
        const [label, cls] = STATUS[p.status];
        return (
          <li key={p.id}>
            <Link href={`/shop/manage/${p.id}`} className="flex items-center gap-4 p-4 hover:bg-zinc-50 dark:hover:bg-white/[0.02]">
              <span className="w-24 aspect-[16/9] shrink-0 overflow-hidden rounded-lg border border-card-line"><ProductCover src={p.coverImage} category={p.category} /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-zinc-800 dark:text-white">{p.title}</span>
                <span className="block text-xs text-zinc-500">{categoryLabel(p.category)} · {priceText(p.price)} · {p.sales} lượt bán</span>
              </span>
              <span className={cn('shrink-0 text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-md', cls)}>{label}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
