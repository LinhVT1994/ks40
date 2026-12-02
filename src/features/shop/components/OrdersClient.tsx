'use client';

import { useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2, QrCode, Receipt, X } from 'lucide-react';
import { toast } from 'sonner';
import { cancelOrderAction, getOrderPaymentAction, type MyOrder, type OrderPayment } from '../actions/cart';
import PaymentPanel from '@/features/consultations/components/PaymentPanel';
import { Dialog } from '@/features/consultations/components/dialog-ui';
import { formatVnd } from '@/features/consultations/lib/payment';
import { cn } from '@/lib/utils';

const fmt = (iso: string) => new Date(iso).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

function StatusBadge({ o }: { o: MyOrder }) {
  const [label, cls] =
    o.status === 'PAID' ? ['Đã thanh toán', 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400']
    : o.status === 'REFUNDED' ? ['Đã hoàn tiền', 'bg-zinc-100 text-zinc-600 dark:bg-white/5']
    : o.status === 'AWAITING_PAYMENT' ? (o.reported ? ['Đang đối chiếu', 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300'] : ['Chờ thanh toán', 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400'])
    : o.reported ? ['Đang đối chiếu', 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300']
    : ['Đã hủy', 'bg-zinc-100 text-zinc-500 dark:bg-white/5'];
  return <span className={cn('inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-md whitespace-nowrap', cls)}>{label}</span>;
}

function PayDialog({ orderId, onClose }: { orderId: string; onClose: () => void }) {
  const router = useRouter();
  const [payment, setPayment] = useState<OrderPayment | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    getOrderPaymentAction(orderId).then(res => (res.success ? setPayment(res.payment) : setError(res.error))).catch(() => setError('Không tải được thông tin thanh toán'));
  }, [orderId]);
  return (
    <Dialog titleId={`pay-${orderId}`} title="Thanh toán đơn hàng" icon={<QrCode />} onClose={onClose} size="lg"
      footer={<><span /><button type="button" onClick={onClose} className="h-9 px-3 rounded-lg text-sm font-medium text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-white/5">Đóng</button></>}>
      {payment ? <PaymentPanel orderId={orderId} payment={payment} onReported={() => router.refresh()} />
        : error ? <p className="py-8 text-center text-sm text-rose-600">{error}</p>
        : <div className="flex items-center justify-center gap-2 py-12 text-sm text-zinc-500"><Loader2 className="w-4 h-4 animate-spin" /> Đang tải…</div>}
    </Dialog>
  );
}

export default function OrdersClient({ orders }: { orders: MyOrder[] }) {
  const router = useRouter();
  const [paying, setPaying] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const cancel = (id: string) => {
    if (!confirm('Hủy đơn hàng này? Nếu bạn đã chuyển tiền, đừng hủy — hãy bấm “Thanh toán” → “Tôi đã chuyển khoản”.')) return;
    startTransition(async () => {
      const res = await cancelOrderAction(id);
      if (!res.success) { toast.error(res.error); return; }
      toast.success('Đã hủy đơn');
      router.refresh();
    });
  };

  if (orders.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-white/10 py-16 text-center">
        <Receipt className="mx-auto w-8 h-8 text-zinc-300" />
        <p className="mt-3 text-sm text-zinc-500">Bạn chưa có đơn hàng nào.</p>
        <Link href="/shop" className="mt-4 inline-flex ui-button">Xem cửa hàng</Link>
      </div>
    );
  }

  return (
    <>
      <ul className="space-y-3">
        {orders.map(o => {
          const open = o.status === 'AWAITING_PAYMENT';
          return (
            <li key={o.id} className="ui-panel p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="flex items-center gap-2 text-sm">
                    <span className="font-mono font-bold tracking-wider text-primary">{o.code ?? 'Miễn phí'}</span>
                    <StatusBadge o={o} />
                  </p>
                  <p className="mt-1 text-xs text-zinc-500 tabular-nums">Đặt lúc {fmt(o.createdAt)}{o.paidAt && ` · thanh toán ${fmt(o.paidAt)}`}</p>
                </div>
                <span className="text-lg font-bold tabular-nums text-zinc-800 dark:text-white">{formatVnd(o.total)}</span>
              </div>
              <ul className="mt-3 space-y-1.5">
                {o.items.map(i => (
                  <li key={i.productId} className="flex items-center justify-between gap-3 text-sm">
                    <Link href={`/shop/${i.slug}`} className="min-w-0 truncate font-medium text-zinc-700 dark:text-slate-200 hover:text-primary">{i.title}</Link>
                    <span className="shrink-0 flex items-center gap-3">
                      <span className="text-xs text-zinc-500 tabular-nums">{i.price > 0 ? formatVnd(i.price) : 'Miễn phí'}</span>
                      {i.newVersion && (i.newVersionNeedsFull
                        ? <Link href={`/shop/${i.slug}`} className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400 whitespace-nowrap hover:underline">Bản {i.newVersion} · cần gói Full</Link>
                        : <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400 whitespace-nowrap">Có bản {i.newVersion}</span>)}
                      {o.status === 'PAID' && <Link href={`/shop/${i.slug}#library`} className="text-xs font-semibold text-primary hover:underline">Tải về</Link>}
                    </span>
                  </li>
                ))}
              </ul>
              {o.cancelReason && o.status !== 'PAID' && <p className="mt-2 text-[11px] text-zinc-500">{o.cancelReason}</p>}
              {open && (
                <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
                  {!o.reported && (
                    <button type="button" onClick={() => cancel(o.id)} disabled={isPending} className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-xs font-medium text-zinc-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10"><X className="w-3.5 h-3.5" /> Hủy đơn</button>
                  )}
                  <button type="button" onClick={() => setPaying(o.id)} className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-brand text-white text-xs font-semibold"><QrCode className="w-3.5 h-3.5" /> {o.reported ? 'Xem hướng dẫn' : 'Thanh toán'}</button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {paying && <PayDialog key={paying} orderId={paying} onClose={() => setPaying(null)} />}
    </>
  );
}
