'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { ArrowUpCircle, Check, Download, Loader2, Pencil, ShoppingCart, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { addToCartAction, claimFreeProductAction } from '../actions/cart';
import type { ProductDetail } from '../actions/products';
import { announceCart } from './CartButton';
import { priceText } from './ProductCard';
import { formatVnd } from '@/features/consultations/lib/payment';
import type { Tier } from '../lib/product';
import { cn } from '@/lib/utils';

/** Price and the buy actions for a product, depending on whether the viewer owns, has it in the cart, or sells it. */
export default function BuyBox({ p }: { p: ProductDetail }) {
  const router = useRouter();
  const { data: session } = useSession();
  const tiered = p.fullPrice !== null;
  const [tier, setTier] = useState<Tier>(p.inCartTier ?? 'FULL');
  const [cartTier, setCartTier] = useState<Tier | null>(p.inCart ? (p.inCartTier ?? 'FULL') : null);
  const inCart = cartTier !== null && (!tiered || cartTier === tier);
  const price = tiered && tier === 'FULL' ? p.fullPrice! : p.price;
  const [isPending, startTransition] = useTransition();
  const loginHref = `/login?callbackUrl=${encodeURIComponent(`/shop/${p.slug}`)}`;

  const add = (thenCheckout: boolean, as: Tier = tier) => startTransition(async () => {
    const res = await addToCartAction(p.id, as);
    if (!res.success) { toast.error(res.error); return; }
    announceCart(res.count);
    setCartTier(as);
    if (thenCheckout) router.push('/cart');
    else toast.success('Đã thêm vào giỏ hàng', { action: { label: 'Xem giỏ', onClick: () => router.push('/cart') } });
  });
  const claim = () => startTransition(async () => {
    const res = await claimFreeProductAction(p.id);
    if (!res.success) { toast.error(res.error); return; }
    toast.success('Đã thêm vào thư viện của bạn');
    router.refresh();
  });

  return (
    <div className="ui-panel p-5 space-y-4">
      <div className="flex items-baseline justify-between gap-3">
        {p.access === 'buyer' ? <span className="text-sm font-semibold text-zinc-700 dark:text-slate-200">{p.tier === 'STANDARD' ? 'Gói Thường' : tiered ? 'Gói Full' : 'Đã mua'}</span>
          : <span className={`text-2xl font-bold tabular-nums ${price > 0 ? 'text-zinc-800 dark:text-white' : 'text-emerald-700 dark:text-emerald-400'}`}>{priceText(price)}</span>}
        {p.sales > 0 && <span className="text-xs text-zinc-500">{p.sales} lượt mua</span>}
      </div>

      {p.access === 'owner' ? (
        <>
          <p className="text-xs text-zinc-500">Đây là sản phẩm của bạn{p.status !== 'PUBLISHED' ? ' (chưa đăng bán)' : ''}.</p>
          <Link href={`/shop/manage/${p.id}`} className="ui-button w-full justify-center"><Pencil className="w-4 h-4" /> Sửa sản phẩm</Link>
        </>
      ) : p.access === 'buyer' && p.tier === 'STANDARD' ? (
        <>
          <p className="flex items-center gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 px-3 py-2.5 text-sm font-semibold text-emerald-800 dark:text-emerald-300"><Check className="w-4 h-4" /> Bạn có gói Thường</p>
          {p.hasNewerForFull && <p className="text-xs text-amber-700 dark:text-amber-400">Đã có bản cập nhật mới hơn lúc bạn mua, dành cho gói Full.</p>}
          {p.upgradePrice !== null && p.onSale && (
            p.inCart && p.inCartTier === 'FULL'
              ? <Link href="/cart" className="ui-button w-full justify-center"><Check className="w-4 h-4" /> Nâng cấp đang trong giỏ · Xem giỏ</Link>
              : <button type="button" onClick={() => add(true, 'FULL')} disabled={isPending} className="ui-button w-full justify-center disabled:opacity-50">
                  {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUpCircle className="w-4 h-4" />} Nâng lên Full · {p.upgradePrice > 0 ? formatVnd(p.upgradePrice) : 'miễn phí'}
                </button>
          )}
          <a href="#library" className="ui-button ui-button-secondary w-full justify-center"><Download className="w-4 h-4" /> Tải về & hướng dẫn</a>
        </>
      ) : p.access === 'buyer' ? (
        <>
          <p className="flex items-center gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 px-3 py-2.5 text-sm font-semibold text-emerald-800 dark:text-emerald-300"><Check className="w-4 h-4" /> Bạn đã sở hữu sản phẩm này</p>
          <a href="#library" className="ui-button w-full justify-center"><Download className="w-4 h-4" /> Tải về & hướng dẫn</a>
        </>
      ) : !p.onSale ? (
        <p className="text-sm text-zinc-500">Sản phẩm hiện không còn bán.</p>
      ) : !session ? (
        <Link href={loginHref} className="ui-button w-full justify-center">Đăng nhập để mua</Link>
      ) : (tiered ? (
        <div role="radiogroup" aria-label="Chọn gói" className="grid gap-2">
          {([['STANDARD', 'Thường', p.price, 'Các file hiện có. Không gồm bản cập nhật sau này.'], ['FULL', 'Full', p.fullPrice!, 'Các file hiện có và mọi bản cập nhật về sau' + (p.hasPrivateLink ? ', kèm link riêng.' : '.')]] as const).map(([t, label, amount, desc]) => (
            <button key={t} type="button" role="radio" aria-checked={tier === t} onClick={() => setTier(t)}
              className={cn('text-left rounded-xl border px-3.5 py-2.5 transition-colors', tier === t ? 'border-primary bg-primary/[0.05] ring-1 ring-primary/30' : 'border-zinc-200 dark:border-white/10 hover:border-primary/40')}>
              <span className="flex items-baseline justify-between gap-2 text-sm font-semibold text-zinc-800 dark:text-white">{label} <span className="tabular-nums">{priceText(amount)}</span></span>
              <span className="mt-0.5 block text-[11px] leading-snug text-zinc-500">{desc}</span>
            </button>
          ))}
        </div>
      ) : null)}
      {p.access === 'none' && p.onSale && session && (price === 0 ? (
        <button type="button" onClick={claim} disabled={isPending} className="ui-button w-full justify-center disabled:opacity-50">
          {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Nhận miễn phí
        </button>
      ) : (
        <div className="grid gap-2">
          <button type="button" onClick={() => (inCart ? router.push('/cart') : add(true))} disabled={isPending} className="ui-button w-full justify-center disabled:opacity-50">
            {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />} Mua ngay
          </button>
          {inCart ? (
            <Link href="/cart" className="ui-button ui-button-secondary w-full justify-center"><Check className="w-4 h-4" /> Đã có trong giỏ · Xem giỏ</Link>
          ) : (
            <button type="button" onClick={() => add(false)} disabled={isPending} className="ui-button ui-button-secondary w-full justify-center disabled:opacity-50">
              <ShoppingCart className="w-4 h-4" /> Thêm vào giỏ
            </button>
          )}
        </div>
      ))}

      <ul className="space-y-1.5 border-t border-zinc-100 dark:border-white/5 pt-3 text-xs text-zinc-500">
        <li>• Thanh toán chuyển khoản, mở khóa sau khi xác nhận.</li>
        {p.files.length > 0 && <li>• {p.files.length} file tải về.</li>}
        {p.hasGuide && <li>• Hướng dẫn cài đặt riêng cho người mua.</li>}
        {p.hasPrivateLink && <li>• Link riêng (repo, trang cài đặt) cho người mua{tiered ? ' gói Full' : ''}.</li>}
      </ul>
    </div>
  );
}
