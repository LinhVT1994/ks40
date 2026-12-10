'use client';

import { useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { confirmNotesOrderAction, rejectNotesOrderAction, type AdminNotesOrderRow, type NotesOrderQueue } from './admin';
import { NOTES_PLANS } from './plan';
import { formatVnd } from '@/features/consultations/lib/payment';
import { cn } from '@/lib/utils';

const fmt = (iso: string) => new Date(iso).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
const day = (iso: string) => new Date(iso).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });

function StatusCell({ o }: { o: AdminNotesOrderRow }) {
  const [label, cls] =
    o.status === 'PAID' ? ['Đã thanh toán', 'bg-emerald-50 text-emerald-700']
    : o.status === 'AWAITING_PAYMENT' ? (o.reportedAt ? ['Đã báo chuyển', 'bg-sky-50 text-sky-700'] : ['Chờ chuyển khoản', 'bg-amber-50 text-amber-700'])
    : o.reportedAt && !o.paidAt ? ['Báo chuyển sau khi hết hạn', 'bg-sky-50 text-sky-700']
    : ['Đã hủy', 'bg-zinc-100 text-zinc-500'];
  return <span className={cn('inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-md whitespace-nowrap dark:bg-white/5', cls)}>{label}</span>;
}

function Actions({ o }: { o: AdminNotesOrderRow }) {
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
  if (!matchable) return null;
  return (
    <div className="flex items-center justify-end gap-1.5">
      <button type="button" onClick={() => { if (confirm(`Xác nhận đã nhận ${formatVnd(o.amount)} với nội dung ${o.code}? Premium của ${o.user.name} sẽ thêm ${NOTES_PLANS[o.plan].days} ngày.`)) run(() => confirmNotesOrderAction(o.id), 'Đã xác nhận, Premium đã bật'); }}
        className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-brand text-white text-xs font-semibold whitespace-nowrap"><Check className="w-3.5 h-3.5" /> Đã nhận tiền</button>
      <button type="button" onClick={() => { const reason = prompt('Lý do (gửi cho người mua):', 'Không tìm thấy giao dịch chuyển khoản'); if (reason !== null) run(() => rejectNotesOrderAction(o.id, reason), 'Đã hủy đơn'); }}
        aria-label="Không tìm thấy giao dịch" title="Không tìm thấy giao dịch" className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-zinc-500 hover:text-rose-600 hover:bg-rose-50"><X className="w-4 h-4" /></button>
    </div>
  );
}

/** Sổ note Premium bought by transfer: match the code against the bank statement, then confirm (Premium turns on) or reject. */
export default function NotesOrdersAdmin({ queue, rows, q }: { queue: NotesOrderQueue; rows: AdminNotesOrderRow[]; q: string }) {
  return (
    <section className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-white/[0.02]">
      <div className="flex flex-wrap items-center gap-1 px-4 pt-3 border-b border-zinc-100 dark:border-white/5">
        {([['awaiting', 'Chờ đối chiếu'], ['all', 'Tất cả']] as const).map(([k, label]) => (
          <Link key={k} href={`/admin/payments?queue=notes&notes=${k}${q ? `&q=${encodeURIComponent(q)}` : ''}`} scroll={false}
            className={cn('relative px-3 py-2.5 text-sm font-semibold', queue === k ? 'text-primary after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:bg-primary after:rounded-full' : 'text-zinc-500 hover:text-zinc-800')}>{label}</Link>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="py-14 text-center text-sm text-zinc-500">{queue === 'awaiting' ? 'Không có đơn Sổ note nào chờ đối chiếu.' : 'Chưa có đơn Sổ note Premium nào.'}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wider text-zinc-500">
                <th className="px-4 py-2.5 font-semibold">Mã</th>
                <th className="px-4 py-2.5 font-semibold text-right">Số tiền</th>
                <th className="px-4 py-2.5 font-semibold">Người mua</th>
                <th className="px-4 py-2.5 font-semibold">Gói · Premium hiện tại</th>
                <th className="px-4 py-2.5 font-semibold">Trạng thái</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-white/5">
              {rows.map(o => (
                <tr key={o.id} className="align-top">
                  <td className="px-4 py-3 font-mono font-bold tracking-wider text-primary whitespace-nowrap">{o.code}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap">{formatVnd(o.amount)}</td>
                  <td className="px-4 py-3"><p className="font-medium text-zinc-800 dark:text-white">{o.user.name}</p><p className="text-xs text-zinc-500">{o.user.email}</p></td>
                  <td className="px-4 py-3">
                    <p className="text-zinc-700 dark:text-slate-200">{NOTES_PLANS[o.plan].name} · {NOTES_PLANS[o.plan].days} ngày</p>
                    <p className="mt-0.5 text-xs text-zinc-500 tabular-nums">{o.user.premiumUntil ? `Đến ${day(o.user.premiumUntil)}` : 'Chưa có'}</p>
                  </td>
                  <td className="px-4 py-3">
                    <StatusCell o={o} />
                    <p className="mt-1 text-[11px] text-zinc-500 tabular-nums">{o.paidAt ? `Xác nhận ${fmt(o.paidAt)}` : o.reportedAt ? `Báo chuyển ${fmt(o.reportedAt)}` : `Tạo ${fmt(o.createdAt)}`}</p>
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
