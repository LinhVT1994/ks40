'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Loader2, Percent, Send, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { recordPayoutAction, type AdminEarnings, type HostEarningsRow } from '../../actions/earnings';
import { saveFeePercentAction } from '../../actions/payment-admin';
import { FEE_PERCENT_MAX, bankOf, formatVnd, vietQrUrl } from '../../lib/payment';
import EarningsChart from '../EarningsChart';
import MonthlyPayouts from './MonthlyPayouts';
import { StatTile } from '../EarningsPanel';
import { Dialog, FieldLabel, GhostButton, PrimaryButton, fieldClass } from '../dialog-ui';
import { cn } from '@/lib/utils';

const fmtDay = (iso: string) => new Date(iso).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });

function FeeCard({ percent }: { percent: number }) {
  const router = useRouter();
  const [draft, setDraft] = useState(String(percent));
  const [isPending, startTransition] = useTransition();
  const value = Number(draft);
  const valid = draft !== '' && Number.isInteger(value) && value >= 0 && value <= FEE_PERCENT_MAX;
  const save = () => startTransition(async () => {
    const res = await saveFeePercentAction(value);
    if (!res.success) { toast.error(res.error); return; }
    toast.success(`Phí nền tảng: ${value}%`);
    router.refresh();
  });
  return (
    <section className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-white/[0.02] p-5 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h2 className="flex items-center gap-2 text-base font-bold text-zinc-800 dark:text-white"><Percent className="w-4 h-4 text-primary" /> Phí nền tảng</h2>
        <p className="text-sm text-zinc-500 mt-0.5">Phần trăm hệ thống giữ lại trên mỗi buổi có phí. Chỉ áp dụng cho lịch đặt sau khi đổi; lịch cũ giữ mức phí lúc đặt.</p>
      </div>
      <div className="flex items-center gap-2">
        <div className="relative w-24">
          <input aria-label="Phí nền tảng (%)" inputMode="numeric" value={draft} onChange={e => setDraft(e.target.value.replace(/\D/g, '').slice(0, 2))}
            className={cn(fieldClass, 'pr-8 tabular-nums font-semibold', !valid && 'border-rose-400')} />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-zinc-400">%</span>
        </div>
        <button type="button" onClick={save} disabled={!valid || value === percent || isPending}
          className="inline-flex items-center gap-1.5 h-10 px-4 rounded-lg bg-brand text-white text-sm font-semibold disabled:opacity-40">
          {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Lưu
        </button>
      </div>
    </section>
  );
}

function PayoutDialog({ host, onClose }: { host: HostEarningsRow; onClose: () => void }) {
  const router = useRouter();
  const [amount, setAmount] = useState(host.summary.balance);
  const [note, setNote] = useState('');
  const [isPending, startTransition] = useTransition();
  const account = host.payoutAccount;
  const tooMuch = amount > host.summary.balance;
  const submit = () => startTransition(async () => {
    const res = await recordPayoutAction({ hostId: host.id, amount, note });
    if (!res.success) { toast.error(res.error); return; }
    toast.success(`Đã ghi nhận ${formatVnd(amount)} cho ${host.name}`);
    onClose();
    router.refresh();
  });

  return (
    <Dialog titleId="payout-title" title={`Trả thu nhập cho ${host.name}`} icon={<Send />} onClose={onClose}
      footer={<>
        <span className="text-[11px] text-zinc-500">Còn phải trả {formatVnd(host.summary.balance)}</span>
        <div className="flex items-center gap-1.5">
          <GhostButton onClick={onClose}>Hủy</GhostButton>
          <PrimaryButton disabled={amount <= 0 || tooMuch || isPending} onClick={submit}>{isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Đã chuyển</PrimaryButton>
        </div>
      </>}>
      {account ? (
        <div className="flex items-center gap-4 rounded-xl border border-zinc-200 dark:border-white/10 p-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- remote VietQR */}
          <img src={vietQrUrl(account, amount > 0 ? amount : undefined, 'LENOTE TU VAN')} alt="QR chuyển khoản cho tác giả" width={104} height={104} className="rounded-lg border border-zinc-200 bg-white p-1" />
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
            <dt className="text-zinc-500">Ngân hàng</dt><dd className="font-semibold">{bankOf(account.bankBin)?.short}</dd>
            <dt className="text-zinc-500">Số TK</dt><dd className="font-semibold tabular-nums">{account.accountNumber}</dd>
            <dt className="text-zinc-500">Chủ TK</dt><dd className="font-semibold">{account.accountName}</dd>
          </dl>
        </div>
      ) : (
        <p className="text-[11px] rounded-lg px-3 py-2 bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">Tác giả chưa thêm tài khoản nhận tiền (menu tài khoản → Thu nhập). Hãy liên hệ để lấy số tài khoản.</p>
      )}
      <div>
        <FieldLabel htmlFor="payout-amount">Số tiền đã chuyển</FieldLabel>
        <div className="relative">
          <input id="payout-amount" inputMode="numeric" value={amount ? amount.toLocaleString('vi-VN') : ''} onChange={e => setAmount(Number(e.target.value.replace(/\D/g, '')) || 0)}
            className={cn(fieldClass, 'pr-10 tabular-nums font-semibold', tooMuch && 'border-rose-400')} />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-zinc-400">đ</span>
        </div>
        {tooMuch && <p className="mt-1 text-[11px] text-rose-600">Không được lớn hơn số còn phải trả.</p>}
      </div>
      <div>
        <FieldLabel htmlFor="payout-note" hint="(không bắt buộc, tác giả thấy được)">Ghi chú</FieldLabel>
        <input id="payout-note" value={note} maxLength={200} onChange={e => setNote(e.target.value)} placeholder="Ví dụ: Thu nhập tháng 10" className={fieldClass} />
      </div>
    </Dialog>
  );
}

/** Platform revenue, what each host is owed, and recording payouts. */
export default function EarningsAdmin({ data }: { data: AdminEarnings }) {
  const [paying, setPaying] = useState<HostEarningsRow | null>(null);
  const { totals, hosts, months, payouts, feePercent, monthly } = data;
  return (
    <div className="space-y-6">
      <FeeCard percent={feePercent} />

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
        <StatTile label="Doanh thu đã ghi nhận" value={formatVnd(totals.gross)} hint={`${totals.sessions} buổi tư vấn và sản phẩm`} />
        <StatTile accent label="Phí nền tảng" value={formatVnd(totals.fees)} />
        <StatTile label="Còn phải trả tác giả" value={formatVnd(totals.balance)} hint={`Đã trả ${formatVnd(totals.paidOut)}`} />
        <StatTile label="Buổi sắp tới (đã thu)" value={formatVnd(totals.upcoming)} hint="Phần của tác giả" />
        <StatTile label="Cần hoàn tiền" value={formatVnd(totals.refundsDue)} hint={`Đã hoàn ${formatVnd(totals.refunded)}`} />
      </div>

      <MonthlyPayouts data={monthly} />

      <EarningsChart months={months} field="fees" title="Phí nền tảng theo tháng" />

      <section className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-white/[0.02] overflow-hidden">
        <h2 className="px-4 pt-4 pb-3 text-sm font-bold text-zinc-800 dark:text-white flex items-center gap-2"><Wallet className="w-4 h-4 text-primary" /> Thu nhập tác giả</h2>
        {hosts.length === 0 ? (
          <p className="py-12 text-center text-sm text-zinc-500">Chưa có buổi tư vấn hay sản phẩm có phí nào.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wider text-zinc-500 border-y border-zinc-100 dark:border-white/5">
                  <th className="px-4 py-2.5 font-semibold">Tác giả</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Giao dịch</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Thu nhập</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Đã trả</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Còn phải trả</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-white/5">
                {hosts.map(h => (
                  <tr key={h.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-zinc-800 dark:text-white">{h.name}</p>
                      <p className="text-xs text-zinc-500">{h.payoutAccount ? `${bankOf(h.payoutAccount.bankBin)?.short} · ${h.payoutAccount.accountNumber}` : 'Chưa có tài khoản nhận tiền'}</p>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{h.summary.sessions}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatVnd(h.summary.earned)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-zinc-500">
                      {formatVnd(h.summary.paidOut)}
                      {h.lastPayoutAt && <span className="block text-[11px]">lần cuối {fmtDay(h.lastPayoutAt)}</span>}
                    </td>
                    <td className={cn('px-4 py-3 text-right tabular-nums font-semibold', h.summary.balance > 0 ? 'text-zinc-800 dark:text-white' : 'text-zinc-400')}>{formatVnd(h.summary.balance)}</td>
                    <td className="px-4 py-3 text-right">
                      {h.summary.balance > 0 && (
                        <button type="button" onClick={() => setPaying(h)} className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-brand text-white text-xs font-semibold whitespace-nowrap">
                          <Send className="w-3.5 h-3.5" /> Trả ngoài kỳ
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {payouts.length > 0 && (
        <section className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-white/[0.02] p-4">
          <h2 className="text-sm font-bold text-zinc-800 dark:text-white">Các lần trả gần đây</h2>
          <ul className="mt-2 divide-y divide-zinc-100 dark:divide-white/5">
            {payouts.map(p => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span><span className="tabular-nums text-zinc-500">{fmtDay(p.paidAt)}</span> · <span className="font-medium">{p.hostName}</span>{p.note && <span className="text-zinc-500"> · {p.note}</span>}</span>
                <span className="font-semibold tabular-nums">{formatVnd(p.amount)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {paying && <PayoutDialog key={paying.id} host={paying} onClose={() => setPaying(null)} />}
    </div>
  );
}
