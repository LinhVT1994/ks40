'use client';

import { useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, Loader2, RotateCcw, X } from 'lucide-react';
import { toast } from 'sonner';
import { confirmDonationAction, refundDonationAction, rejectDonationAction, type AdminDonationRow, type DonationQueue } from '../actions/admin';
import { formatVnd } from '@/features/consultations/lib/payment';
import { cn } from '@/lib/utils';

const fmt = (iso: string) => new Date(iso).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });

function StatusCell({ o }: { o: AdminDonationRow }) {
  const [label, cls] =
    o.status === 'PAID' ? ['Đã thanh toán', 'bg-emerald-50 text-emerald-700']
    : o.status === 'REFUNDED' ? ['Đã hoàn tiền', 'bg-zinc-100 text-zinc-600']
    : o.status === 'AWAITING_PAYMENT' ? (o.reportedAt ? ['Đã báo chuyển', 'bg-sky-50 text-sky-700'] : ['Chờ chuyển khoản', 'bg-amber-50 text-amber-700'])
    : o.reportedAt && !o.paidAt ? ['Báo chuyển sau khi hết hạn', 'bg-sky-50 text-sky-700']
    : ['Đã hủy', 'bg-zinc-100 text-zinc-500'];
  return <span className={cn('inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-md whitespace-nowrap dark:bg-white/5', cls)}>{label}</span>;
}

function Actions({ o }: { o: AdminDonationRow }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const run = (fn: () => Promise<{ success: boolean; error?: string }>, ok: string) => startTransition(async () => {
    const res = await fn();
    if (!res.success) { toast.error(res.error ?? 'Đã có lỗi'); return; }
    toast.success(ok);
    router.refresh();
  });
  const matchable = !o.paidAt && (o.status === 'AWAITING_PAYMENT' || (o.status === 'CANCELLED' && !!o.reportedAt));
  if (isPending) return <Loader2 className="w-4 h-4 animate-spin text-zinc-400" />;
  return (
    <div className="flex items-center justify-end gap-1.5">
      {matchable && (
        <>
          <button type="button" onClick={() => { if (confirm(`Xác nhận đã nhận ${formatVnd(o.amount)} với nội dung ${o.code}?`)) run(() => confirmDonationAction(o.id), 'Đã xác nhận, tác giả đã được báo'); }}
            className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-brand text-white text-xs font-semibold whitespace-nowrap"><Check className="w-3.5 h-3.5" /> Đã nhận tiền</button>
          <button type="button" onClick={() => { const reason = prompt('Lý do (gửi cho người ủng hộ):', 'Không tìm thấy giao dịch chuyển khoản'); if (reason !== null) run(() => rejectDonationAction(o.id, reason), 'Đã hủy khoản ủng hộ'); }}
            aria-label="Không tìm thấy giao dịch" title="Không tìm thấy giao dịch" className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-zinc-500 hover:text-rose-600 hover:bg-rose-50"><X className="w-4 h-4" /></button>
        </>
      )}
      {o.status === 'PAID' && (
        <button type="button" onClick={() => { const reason = prompt(`Đã chuyển trả ${formatVnd(o.amount)} cho ${o.donor.name}? Khoản này sẽ bị trừ khỏi thu nhập của tác giả. Ghi chú:`, 'Hoàn tiền theo yêu cầu'); if (reason !== null) run(() => refundDonationAction(o.id, reason), 'Đã ghi nhận hoàn tiền'); }}
          className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-zinc-300 text-xs font-semibold text-zinc-600 dark:text-slate-300 dark:border-white/10 whitespace-nowrap"><RotateCcw className="w-3.5 h-3.5" /> Hoàn tiền</button>
      )}
    </div>
  );
}

/** Readers' donations paid by transfer: match the code against the bank statement, then confirm, reject or refund. */
export default function DonationsAdmin({ queue, rows, q }: { queue: DonationQueue; rows: AdminDonationRow[]; q: string }) {
  return (
    <section className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-white/[0.02]">
      <div className="flex flex-wrap items-center gap-1 px-4 pt-3 border-b border-zinc-100 dark:border-white/5">
        {([['awaiting', 'Chờ đối chiếu'], ['all', 'Tất cả']] as const).map(([k, label]) => (
          <Link key={k} href={`/admin/payments?queue=donations&donations=${k}${q ? `&q=${encodeURIComponent(q)}` : ''}`} scroll={false}
            className={cn('relative px-3 py-2.5 text-sm font-semibold', queue === k ? 'text-primary after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:bg-primary after:rounded-full' : 'text-zinc-500 hover:text-zinc-800')}>{label}</Link>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="py-14 text-center text-sm text-zinc-500">{queue === 'awaiting' ? 'Không có khoản ủng hộ nào chờ đối chiếu.' : 'Chưa có khoản ủng hộ nào.'}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wider text-zinc-500">
                <th className="px-4 py-2.5 font-semibold">Mã</th>
                <th className="px-4 py-2.5 font-semibold text-right">Số tiền</th>
                <th className="px-4 py-2.5 font-semibold">Người ủng hộ</th>
                <th className="px-4 py-2.5 font-semibold">Tác giả · Lời nhắn</th>
                <th className="px-4 py-2.5 font-semibold">Trạng thái</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-white/5">
              {rows.map(o => (
                <tr key={o.id} className="align-top">
                  <td className="px-4 py-3 font-mono font-bold tracking-wider text-primary whitespace-nowrap">{o.code}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap">{formatVnd(o.amount)}</td>
                  <td className="px-4 py-3"><p className="font-medium text-zinc-800 dark:text-white">{o.donor.name}{o.anonymous && <span className="ml-1 text-xs font-normal text-zinc-500">(ẩn tên với tác giả)</span>}</p><p className="text-xs text-zinc-500">{o.donor.email}</p></td>
                  <td className="px-4 py-3">
                    <p className="text-zinc-700 dark:text-slate-200">{o.recipient.name}{o.article && <> <span className="text-xs text-zinc-500">· <Link href={`/article/${o.article.slug}`} className="hover:underline">{o.article.title}</Link></span></>}</p>
                    {o.message && <p className="mt-0.5 max-w-xs text-xs italic text-zinc-500">“{o.message}”</p>}
                  </td>
                  <td className="px-4 py-3">
                    <StatusCell o={o} />
                    <p className="mt-1 text-[11px] text-zinc-500 tabular-nums">{o.reportedAt ? `Báo chuyển ${fmt(o.reportedAt)}` : `Tạo ${fmt(o.createdAt)}`}</p>
                    {o.note && o.status !== 'AWAITING_PAYMENT' && <p className="mt-0.5 text-[11px] text-zinc-500">{o.note}</p>}
                  </td>
                  <td className="px-4 py-3"><Actions o={o} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
