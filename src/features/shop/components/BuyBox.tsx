'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { ArrowUpCircle, Check, Clock, Download, FileArchive, FlaskConical, Link2, Loader2, Minus, Pencil, RefreshCw, ShieldCheck, ShoppingCart, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { addToCartAction, claimFreeProductAction } from '../actions/cart';
import type { ProductDetail } from '../actions/products';
import { announceCart } from './CartButton';
import { priceText } from './ProductCard';
import { trialEnd } from '../lib/product';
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

  const canTry = p.trial && price > 0 && (p.files.length > 0 || p.hasGuide);
  const tryClass = 'ui-button ui-button-secondary w-full justify-center';
  const tryLabel = <><FlaskConical className="w-4 h-4" /> Tải bản dùng thử {p.trialDays} ngày</>;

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
    <div className="ui-panel p-5 space-y-4 !rounded-[1.75rem]">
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
      ) : (tiered ? (
        <div role="radiogroup" aria-label="Chọn gói" className="grid gap-2.5">
          {(['STANDARD', 'FULL'] as const).map(t => {
            const full = t === 'FULL';
            const perks: [boolean, string][] = [
              [true, p.files.length > 0 ? `${p.files.length} file hiện có` : 'Các file hiện có'],
              ...(p.hasGuide ? [[true, 'Hướng dẫn cài đặt'] as [boolean, string]] : []),
              [full, 'Mọi bản cập nhật về sau'],
              ...(p.hasPrivateLink ? [[full, 'Link riêng (repo, trang cài đặt)'] as [boolean, string]] : []),
            ];
            const on = tier === t;
            return (
              <button key={t} type="button" role="radio" aria-checked={on} onClick={() => setTier(t)}
                className={cn('relative text-left rounded-2xl border px-4 pb-3.5 pt-3 transition-all',
                  on ? 'border-primary bg-primary/[0.04] ring-1 ring-primary/30 shadow-[0_6px_20px_-10px_rgba(0,113,227,0.35)]' : 'border-zinc-200 dark:border-white/10 hover:border-primary/40')}>
                {full && <span className="absolute -top-2.5 right-3 rounded-full bg-brand px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-sm">Khuyên dùng</span>}
                <span className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-semibold text-zinc-800 dark:text-white">
                    <span className={cn('flex h-4 w-4 items-center justify-center rounded-full border-2 transition-colors', on ? 'border-primary' : 'border-zinc-300 dark:border-white/20')}>
                      {on && <span className="h-1.5 w-1.5 rounded-full bg-primary" />}
                    </span>
                    {full ? 'Gói Full' : 'Gói Thường'}
                  </span>
                  <span className="text-base font-bold tabular-nums text-zinc-800 dark:text-white">{priceText(full ? p.fullPrice! : p.price)}</span>
                </span>
                <ul className="mt-2.5 space-y-1 pl-6">
                  {perks.map(([yes, label]) => (
                    <li key={label} className={cn('flex items-center gap-1.5 text-[12px] leading-snug', yes ? 'text-zinc-600 dark:text-slate-300' : 'text-zinc-400 dark:text-slate-500')}>
                      {yes ? <Check className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" /> : <Minus className="w-3.5 h-3.5 shrink-0" />}
                      <span className={yes ? '' : 'line-through decoration-zinc-300 dark:decoration-white/20'}>{label}</span>
                    </li>
                  ))}
                </ul>
              </button>
            );
          })}
        </div>
      ) : null)}
      {p.access === 'none' && p.onSale && (!session ? (
        <Link href={loginHref} className="ui-button w-full justify-center">{price === 0 ? 'Đăng nhập để nhận' : 'Đăng nhập để mua'}</Link>
      ) : price === 0 ? (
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

      {canTry && (p.trial!.state === 'ended' ? (
        <p className="text-center text-xs text-zinc-500">Bạn đã dùng hết {p.trialDays} ngày thử. Mua để dùng tiếp.</p>
      ) : (
        <div className="space-y-2 border-t border-zinc-100 dark:border-white/5 pt-3.5">
          {p.trial!.state === 'login' ? <Link href={`${loginHref}${encodeURIComponent('#trial')}`} className={tryClass}>{tryLabel}</Link>
            // One file downloads at once and the page moves to the setup steps; several are picked there.
            : p.files.length === 1 ? <a href={`/api/download/product/${p.files[0].id}`} onClick={() => document.getElementById('trial')?.scrollIntoView({ behavior: 'smooth' })} className={tryClass}>{tryLabel}</a>
            : <a href="#trial" className={tryClass}>{tryLabel}</a>}
          <p className="text-center text-xs text-zinc-500">
            {p.trial!.state === 'active' ? `Bạn đang dùng thử, đến ${trialEnd(p.trial!.endsAt!)}.` : p.trial!.state === 'login' ? 'Cần đăng nhập. Chưa phải thanh toán.' : 'Chưa phải thanh toán. Tính ngày từ lần chạy đầu tiên.'}
          </p>
        </div>
      ))}

      <ul className="space-y-2 border-t border-zinc-100 dark:border-white/5 pt-3.5 text-xs text-zinc-500">
        <li className="flex items-start gap-2"><ShieldCheck className="w-3.5 h-3.5 mt-px shrink-0 text-emerald-600 dark:text-emerald-400" /> Thanh toán một lần bằng chuyển khoản, mở khóa ngay khi xác nhận.</li>
        {p.access === 'none' && p.onSale && price > 0 && !canTry && (
          <li className="flex items-start gap-2"><Clock className={cn('w-3.5 h-3.5 mt-px shrink-0', p.trialDays ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-400')} /> {p.trialDays ? <strong className="font-semibold text-emerald-700 dark:text-emerald-400">Dùng thử miễn phí {p.trialDays} ngày.</strong> : 'Không có bản dùng thử.'}</li>
        )}
        {p.files.length > 0 && <li className="flex items-start gap-2"><FileArchive className="w-3.5 h-3.5 mt-px shrink-0 text-zinc-400" /> {p.files.length} file tải về{p.hasGuide ? ', kèm hướng dẫn cài đặt' : ''}.</li>}
        {(!tiered || tier === 'FULL') && <li className="flex items-start gap-2"><RefreshCw className="w-3.5 h-3.5 mt-px shrink-0 text-zinc-400" /> Bản cập nhật về sau miễn phí{tiered ? ' với gói Full' : ''}.</li>}
        {p.hasPrivateLink && !tiered && <li className="flex items-start gap-2"><Link2 className="w-3.5 h-3.5 mt-px shrink-0 text-zinc-400" /> Link riêng (repo, trang cài đặt) cho người mua.</li>}
      </ul>
    </div>
  );
}
