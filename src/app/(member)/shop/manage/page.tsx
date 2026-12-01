import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { Plus } from 'lucide-react';
import { auth } from '@/auth';
import { getMyProductsAction } from '@/features/shop/actions/products';
import { ProductCover, priceText } from '@/features/shop/components/ProductCard';
import { categoryLabel } from '@/features/shop/lib/product';
import { cn } from '@/lib/utils';

export const metadata: Metadata = { title: 'Cửa hàng của tôi', robots: { index: false, follow: false } };

const STATUS = {
  PUBLISHED: ['Đang bán', 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400'],
  DRAFT: ['Bản nháp', 'bg-zinc-100 text-zinc-600 dark:bg-white/5'],
  HIDDEN: ['Bị ẩn', 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300'],
} as const;

export default async function ManageShopPage() {
  const session = await auth();
  if (!session?.user) redirect('/login?callbackUrl=/shop/manage');
  const data = await getMyProductsAction();
  if (!data || (!data.canSell && data.products.length === 0)) redirect('/shop');

  return (
    <div className="mx-auto px-4 md:px-8 py-10 w-full max-w-[1000px] animate-in fade-in duration-500">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
        <div>
          <p className="ui-eyebrow mb-4">Cửa hàng</p>
          <h1 className="text-3xl font-display font-bold text-zinc-800 dark:text-white tracking-tight">Cửa hàng của tôi</h1>
          <p className="text-zinc-500 mt-2 text-sm">Sản phẩm bạn bán. Thu nhập từ các lượt bán nằm trong <Link href="/earnings" className="text-primary hover:underline">Thu nhập</Link>.</p>
        </div>
        {data.canSell && <Link href="/shop/manage/new" className="ui-button"><Plus className="w-4 h-4" /> Thêm sản phẩm</Link>}
      </div>
      {!data.canSell && <p className="mb-4 text-[11px] rounded-lg px-3 py-2 bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">Quyền bán sản phẩm của bạn đã bị tắt; sản phẩm đang ẩn khỏi cửa hàng. Người đã mua vẫn tải được.</p>}

      {data.products.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-white/10 py-16 text-center">
          <p className="text-sm text-zinc-500">Bạn chưa có sản phẩm nào.</p>
          <Link href="/shop/manage/new" className="mt-4 inline-flex ui-button"><Plus className="w-4 h-4" /> Tạo sản phẩm đầu tiên</Link>
        </div>
      ) : (
        <ul className="ui-panel divide-y divide-zinc-100 dark:divide-white/5 overflow-hidden">
          {data.products.map(p => {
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
      )}
    </div>
  );
}
