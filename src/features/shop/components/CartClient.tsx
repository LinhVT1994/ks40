'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2, ShoppingBag, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { checkoutAction, removeFromCartAction, type CartLine, type OrderPayment } from '../actions/cart';
import PaymentPanel from '@/features/consultations/components/PaymentPanel';
import { formatVnd } from '@/features/consultations/lib/payment';
import { announceCart } from './CartButton';
import { ProductCover, priceText } from './ProductCard';
import { cn } from '@/lib/utils';

/** Cart lines, checkout, then the transfer instructions for the new order. */
export default function CartClient({ initial }: { initial: CartLine[] }) {
  const router = useRouter();
  const [lines, setLines] = useState(initial);
  const [order, setOrder] = useState<{ id: string; payment: OrderPayment } | null>(null);
  const [isPending, startTransition] = useTransition();
  const buyable = lines.filter(l => !l.blocked);
  const total = buyable.reduce((n, l) => n + l.price, 0);

  const remove = (productId: string) => startTransition(async () => {
    const res = await removeFromCartAction(productId);
    if (!res.success) { toast.error(res.error); return; }
    setLines(ls => ls.filter(l => l.productId !== productId));
    announceCart(res.count);
  });
  const checkout = () => startTransition(async () => {
    const res = await checkoutAction();
    if (!res.success) { toast.error(res.error); return; }
    const left = lines.filter(l => l.blocked);
    setLines(left);
    announceCart(left.length);
    if (res.payment) { setOrder({ id: res.orderId, payment: res.payment }); return; }
    toast.success('Đã thêm vào thư viện của bạn');
    router.push('/orders');
  });

  if (order) {
    return (
      <div className="ui-panel p-5 sm:p-6 space-y-4">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Đơn hàng đã tạo</p>
          <h2 className="mt-1 text-lg font-semibold text-zinc-800 dark:text-white">Chuyển khoản {formatVnd(order.payment.amount)} để nhận sản phẩm</h2>
        </div>
        <PaymentPanel orderId={order.id} payment={order.payment} onReported={() => router.refresh()} />
        <p className="text-[11px] text-zinc-500">Bạn có thể mở lại hướng dẫn này trong <Link href="/orders" className="text-primary hover:underline">Đơn hàng</Link>.</p>
      </div>
    );
  }

  if (lines.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-white/10 py-16 text-center">
        <ShoppingBag className="mx-auto w-8 h-8 text-zinc-300" />
        <p className="mt-3 text-sm text-zinc-500">Giỏ hàng đang trống.</p>
        <Link href="/shop" className="mt-4 inline-flex ui-button">Xem cửa hàng</Link>
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_300px] items-start">
      <ul className="ui-panel divide-y divide-zinc-100 dark:divide-white/5 overflow-hidden">
        {lines.map(l => (
          <li key={l.productId} className={cn('flex items-center gap-4 p-4', l.blocked && 'opacity-60')}>
            <Link href={`/shop/${l.slug}`} className="w-24 aspect-[16/9] shrink-0 overflow-hidden rounded-lg border border-card-line">
              <ProductCover src={l.coverImage} label={l.categoryLabel} />
            </Link>
            <div className="min-w-0 flex-1">
              <Link href={`/shop/${l.slug}`} className="block truncate text-sm font-semibold text-zinc-800 dark:text-white hover:text-primary">{l.title}</Link>
              <p className="text-xs text-zinc-500">{l.tiered && <span className="font-semibold text-primary">{l.upgrade ? 'Nâng cấp lên Full' : l.tier === 'FULL' ? 'Gói Full' : 'Gói Thường'} · </span>}bởi {l.sellerName}</p>
              {l.blocked && <p className="mt-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">{l.blocked} · sẽ không được thanh toán</p>}
            </div>
            <span className="shrink-0 text-sm font-semibold tabular-nums">{priceText(l.price)}</span>
            <button type="button" onClick={() => remove(l.productId)} disabled={isPending} aria-label={`Bỏ ${l.title} khỏi giỏ`}
              className="shrink-0 w-8 h-8 inline-flex items-center justify-center rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10"><Trash2 className="w-4 h-4" /></button>
          </li>
        ))}
      </ul>

      <aside className="ui-panel p-5 space-y-4 lg:sticky lg:top-24">
        <div className="flex items-baseline justify-between">
          <span className="text-sm text-zinc-500">{buyable.length} sản phẩm</span>
          <span className="text-2xl font-bold tabular-nums text-zinc-800 dark:text-white">{formatVnd(total)}</span>
        </div>
        <button type="button" onClick={checkout} disabled={isPending || buyable.length === 0} className="ui-button w-full justify-center disabled:opacity-50">
          {isPending && <Loader2 className="w-4 h-4 animate-spin" />} {total > 0 ? 'Thanh toán' : 'Nhận miễn phí'}
        </button>
        <p className="text-[11px] text-zinc-500 leading-relaxed">{total > 0 ? 'Thanh toán bằng chuyển khoản ngân hàng kèm mã đơn. Sản phẩm mở khóa ngay khi quản trị viên xác nhận khoản tiền.' : 'Sản phẩm miễn phí được thêm vào thư viện của bạn ngay.'}</p>
      </aside>
    </div>
  );
}
