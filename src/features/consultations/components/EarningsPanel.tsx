'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarClock, Check, Landmark, Loader2, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { savePayoutAccountAction, type EarningSession, type MyEarnings } from '../actions/earnings';
import { BANKS, bankOf, formatVnd, normalizeAccountName, type PaymentAccount } from '../lib/payment';
import type { EarningState } from '../lib/earnings';
import { monthLabel, type PayoutPlan } from '../lib/payouts';
import EarningsChart from './EarningsChart';
import { Select, fieldClass } from './dialog-ui';
import { cn } from '@/lib/utils';

const fmtDay = (iso: string) => new Date(iso).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });

export function StatTile({ label, value, hint, accent }: { label: string; value: string; hint?: string; accent?: boolean }) {
  return (
    <div className={cn('rounded-2xl border px-4 py-3.5', accent ? 'border-primary/30 bg-primary/5' : 'border-zinc-200 dark:border-white/10 bg-surface dark:bg-white/[0.02]')}>
      <p className="text-[11px] font-medium text-zinc-500">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums text-zinc-800 dark:text-white">{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-zinc-500">{hint}</p>}
    </div>
  );
}

const STATE: Record<EarningState, [string, string]> = {
  earned: ['Đã ghi nhận', 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400'],
  upcoming: ['Sắp diễn ra', 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300'],
  refund: ['Hoàn tiền', 'bg-zinc-100 text-zinc-500 dark:bg-white/5'],
  none: ['', ''],
};

function StateBadge({ s }: { s: EarningSession }) {
  // An earned item is either waiting for the next monthly payout, or already paid out.
  const [label, cls] = s.state === 'earned'
    ? (s.settled ? ['Đã trả', STATE.earned[1]] : ['Chờ trả', 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300'])
    : STATE[s.state];
  return <span className={cn('inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-md whitespace-nowrap', cls)}>{s.state === 'refund' && s.refunded ? 'Đã hoàn tiền' : label}</span>;
}

/** Where admins send this creator's money (also in Settings, where it sits in that page's own panel). */
export function PayoutAccountCard({ account, className = 'ui-panel p-4 sm:p-5' }: { account: PaymentAccount | null; className?: string }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<PaymentAccount>(account ?? { bankBin: '', accountNumber: '', accountName: '' });
  const [isPending, startTransition] = useTransition();
  const bank = account && bankOf(account.bankBin);

  const save = () => startTransition(async () => {
    const res = await savePayoutAccountAction(draft);
    if (!res.success) { toast.error(res.error); return; }
    toast.success('Đã lưu tài khoản nhận tiền');
    setEditing(false);
    router.refresh();
  });

  return (
    <section className={className}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-800 dark:text-white"><Landmark className="w-4 h-4 text-primary" /> Tài khoản nhận thu nhập</h2>
          <p className="text-xs text-zinc-500 mt-0.5">Quản trị viên chuyển thu nhập của bạn vào tài khoản này. Khi có tài khoản, bạn đọc có thể ủng hộ bạn ở cuối bài viết và trang hồ sơ.</p>
        </div>
        {account && !editing && (
          <button type="button" onClick={() => { setDraft(account); setEditing(true); }} className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-zinc-300 dark:border-white/10 text-xs font-semibold text-zinc-700 dark:text-slate-200 hover:border-primary/50">
            <Pencil className="w-3.5 h-3.5" /> Sửa
          </button>
        )}
      </div>
      {editing || !account ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="po-bank" className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-slate-300">Ngân hàng</label>
            <Select id="po-bank" value={draft.bankBin} onChange={e => setDraft(d => ({ ...d, bankBin: e.target.value }))}>
              <option value="">Chọn ngân hàng…</option>
              {BANKS.map(b => <option key={b.bin} value={b.bin}>{b.short}</option>)}
            </Select>
          </div>
          <div>
            <label htmlFor="po-number" className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-slate-300">Số tài khoản</label>
            <input id="po-number" inputMode="numeric" value={draft.accountNumber} onChange={e => setDraft(d => ({ ...d, accountNumber: e.target.value.replace(/\D/g, '') }))} className={cn(fieldClass, 'tabular-nums')} />
          </div>
          <div>
            <label htmlFor="po-name" className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-slate-300">Chủ tài khoản</label>
            <input id="po-name" value={draft.accountName} placeholder="NGUYEN VAN A" onChange={e => setDraft(d => ({ ...d, accountName: e.target.value }))}
              onBlur={() => setDraft(d => ({ ...d, accountName: normalizeAccountName(d.accountName) }))} className={cn(fieldClass, 'uppercase')} />
          </div>
          <div className="sm:col-span-3 flex justify-end gap-2">
            {account && <button type="button" onClick={() => setEditing(false)} className="h-9 px-3 rounded-lg text-sm text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-white/5">Hủy</button>}
            <button type="button" onClick={save} disabled={isPending} className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-brand text-white text-sm font-semibold disabled:opacity-50">
              {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Lưu tài khoản
            </button>
          </div>
        </div>
      ) : (
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-zinc-500">Ngân hàng</dt><dd className="font-semibold">{bank?.short}</dd>
          <dt className="text-zinc-500">Số tài khoản</dt><dd className="font-semibold tabular-nums">{account.accountNumber}</dd>
          <dt className="text-zinc-500">Chủ tài khoản</dt><dd className="font-semibold">{account.accountName}</dd>
        </dl>
      )}
    </section>
  );
}

/** When the next monthly payout comes and how much; what this month has earned so far. */
function NextPayoutCard({ plan, hasAccount }: { plan: PayoutPlan; hasAccount: boolean }) {
  const { next, accruing, schedule } = plan;
  return (
    <section className="ui-panel p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-800 dark:text-white"><CalendarClock className="w-4 h-4 text-primary" /> Kỳ trả tiếp theo</h2>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-zinc-800 dark:text-white">{next.belowMinimum && next.amount === 0 ? '—' : formatVnd(next.amount)}</p>
          <p className="mt-0.5 text-xs text-zinc-500">
            Thu nhập tháng {monthLabel(next.period)}, chuyển {next.overdue ? <>trong vài ngày tới (lịch là ngày {next.date})</> : <>vào ngày <span className="font-semibold text-zinc-700 dark:text-slate-200">{next.date}</span></>}
          </p>
        </div>
        <div className="text-right">
          <p className="text-[11px] text-zinc-500">Đang tích luỹ tháng này</p>
          <p className="mt-0.5 text-base font-semibold tabular-nums text-zinc-800 dark:text-white">{formatVnd(accruing)}</p>
        </div>
      </div>
      <p className="mt-3 text-[11px] leading-relaxed text-zinc-500">
        Lenote trả thu nhập mỗi tháng một lần: thu nhập của tháng nào được chuyển vào ngày {schedule.day} tháng sau.
        {schedule.minimum > 0 && <> Dưới {formatVnd(schedule.minimum)} sẽ được cộng dồn sang kỳ sau.</>}
        {next.belowMinimum && next.amount > 0 && <span className="text-amber-600"> Hiện chưa đủ mức tối thiểu.</span>}
        {!hasAccount && <span className="text-amber-600"> Bạn cần thêm tài khoản nhận tiền bên dưới để nhận thu nhập.</span>}
      </p>
    </section>
  );
}

/** Host earnings: balance, payouts, monthly chart and per-session breakdown. */
export default function EarningsPanel({ data }: { data: MyEarnings }) {
  const { summary, months, sessions, payouts, payoutAccount, feePercent, plan } = data;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <StatTile accent label="Chờ nhận" value={formatVnd(summary.balance)} hint={summary.balance > 0 && !payoutAccount ? 'Hãy thêm tài khoản nhận tiền' : 'Đã hoàn thành, chưa chuyển'} />
        <StatTile label="Đã nhận" value={formatVnd(summary.paidOut)} hint={`${payouts.length} lần chuyển`} />
        <StatTile label="Tổng thu nhập" value={formatVnd(summary.earned)} hint={`${summary.sessions} buổi tư vấn và sản phẩm đã bán`} />
        <StatTile label="Sắp tới" value={formatVnd(summary.upcoming)} hint="Buổi tư vấn đã trả tiền, chưa diễn ra" />
      </div>

      <NextPayoutCard plan={plan} hasAccount={!!payoutAccount} />

      <PayoutAccountCard account={payoutAccount} />

      <EarningsChart months={months} field="earned" title="Thu nhập theo tháng" />

      <section className="ui-panel overflow-hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 sm:px-5 pt-4 pb-3">
          <h2 className="text-sm font-semibold text-zinc-800 dark:text-white">Chi tiết thu nhập</h2>
          <p className="text-[11px] text-zinc-500">Thu nhập = giá − phí nền tảng{feePercent > 0 ? ` (hiện ${feePercent}%)` : ''}. Buổi tư vấn tính khi đã diễn ra, sản phẩm và tiền ủng hộ tính khi đã nhận được tiền.</p>
        </div>
        {sessions.length === 0 ? (
          <p className="px-5 pb-8 pt-4 text-center text-sm text-zinc-500">Chưa có buổi tư vấn, sản phẩm có phí hay khoản ủng hộ nào.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wider text-zinc-500 border-y border-zinc-100 dark:border-white/5">
                  <th className="px-4 sm:px-5 py-2 font-semibold">Ngày</th>
                  <th className="px-3 py-2 font-semibold">Khách · Nội dung</th>
                  <th className="px-3 py-2 font-semibold text-right">Giá</th>
                  <th className="px-3 py-2 font-semibold text-right">Phí</th>
                  <th className="px-3 py-2 font-semibold text-right">Bạn nhận</th>
                  <th className="px-4 sm:px-5 py-2 font-semibold">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-white/5">
                {sessions.map(s => (
                  <tr key={s.id} className={cn(s.state === 'refund' && 'text-zinc-400')}>
                    <td className="px-4 sm:px-5 py-2.5 tabular-nums whitespace-nowrap">{fmtDay(s.startAt)}</td>
                    <td className="px-3 py-2.5">
                      <span className="mr-1.5 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold bg-zinc-100 text-zinc-600 dark:bg-white/5 dark:text-slate-300">{s.kind === 'shop' ? 'Sản phẩm' : s.kind === 'donation' ? 'Ủng hộ' : 'Tư vấn'}</span>
                      <span className="font-medium text-zinc-800 dark:text-white">{s.guestName}</span>{s.packageName && <span className="text-zinc-500"> · {s.packageName}</span>}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap">{formatVnd(s.price)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap text-zinc-500">{s.fee > 0 ? `−${formatVnd(s.fee)}` : '0đ'}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap font-semibold">{s.state === 'refund' ? '—' : formatVnd(s.net)}</td>
                    <td className="px-4 sm:px-5 py-2.5"><StateBadge s={s} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {payouts.length > 0 && (
        <section className="ui-panel p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-zinc-800 dark:text-white">Lịch sử nhận tiền</h2>
          <ul className="mt-3 divide-y divide-zinc-100 dark:divide-white/5">
            {payouts.map(p => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span><span className="tabular-nums text-zinc-500">{fmtDay(p.paidAt)}</span>{p.note && <span className="text-zinc-500"> · {p.note}</span>}</span>
                <span className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">+{formatVnd(p.amount)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
