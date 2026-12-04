'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarClock, Check, CheckCheck, CheckCircle2, ChevronDown, Download, Loader2, Send, Settings2 } from 'lucide-react';
import { toast } from 'sonner';
import { payAllMonthlyAction, payMonthlyAction, savePayoutScheduleAction, type MonthlyPayoutRow, type MonthlyPayouts as Data, type PayoutItem } from '../../actions/earnings';
import { bankOf, formatVnd, vietQrUrl } from '../../lib/payment';
import { monthLabel } from '../../lib/payouts';
import { Dialog, FieldLabel, GhostButton, PrimaryButton, fieldClass } from '../dialog-ui';
import { cn } from '@/lib/utils';

/** Transfer memo: short, no diacritics, so every bank keeps it intact. */
const memo = (period: string) => `LENOTE THU NHAP ${period.slice(5)} ${period.slice(0, 4)}`;

function downloadCsv(data: Data) {
  const due = data.rows.filter(r => !r.paid && !r.belowMinimum && r.payoutAccount);
  const cell = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const lines = [
    ['Ngân hàng', 'Mã ngân hàng (BIN)', 'Số tài khoản', 'Chủ tài khoản', 'Số tiền', 'Nội dung', 'Tác giả'].map(cell).join(','),
    ...due.map(r => [bankOf(r.payoutAccount!.bankBin)?.short ?? '', r.payoutAccount!.bankBin, r.payoutAccount!.accountNumber, r.payoutAccount!.accountName, r.amount, memo(data.period), r.name].map(cell).join(',')),
  ];
  // BOM so Excel reads the Vietnamese names as UTF-8.
  const url = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `lenote-tra-thu-nhap-${data.period}.csv` });
  a.click();
  URL.revokeObjectURL(url);
}

function ScheduleDialog({ schedule, onClose }: { schedule: Data['schedule']; onClose: () => void }) {
  const router = useRouter();
  const [day, setDay] = useState(String(schedule.day));
  const [minimum, setMinimum] = useState(schedule.minimum);
  const [isPending, start] = useTransition();
  const valid = Number.isInteger(Number(day)) && Number(day) >= 1 && Number(day) <= 28;
  const save = () => start(async () => {
    const res = await savePayoutScheduleAction({ day: Number(day), minimum });
    if (!res.success) { toast.error(res.error); return; }
    toast.success('Đã lưu lịch trả thu nhập');
    onClose();
    router.refresh();
  });
  return (
    <Dialog titleId="schedule-title" title="Lịch trả thu nhập" icon={<Settings2 />} onClose={onClose}
      footer={<div className="ml-auto flex items-center gap-1.5">
        <GhostButton onClick={onClose}>Hủy</GhostButton>
        <PrimaryButton disabled={!valid || isPending} onClick={save}>{isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Lưu</PrimaryButton>
      </div>}>
      <div>
        <FieldLabel htmlFor="payout-day" hint="(1–28)">Ngày trả hằng tháng</FieldLabel>
        <input id="payout-day" inputMode="numeric" value={day} onChange={e => setDay(e.target.value.replace(/\D/g, '').slice(0, 2))} className={cn(fieldClass, 'tabular-nums', !valid && 'border-rose-400')} />
        <p className="mt-1 text-[11px] text-zinc-500">Thu nhập của một tháng được trả vào ngày này của tháng sau.</p>
      </div>
      <div>
        <FieldLabel htmlFor="payout-min">Mức tối thiểu</FieldLabel>
        <div className="relative">
          <input id="payout-min" inputMode="numeric" value={minimum ? minimum.toLocaleString('vi-VN') : '0'} onChange={e => setMinimum(Math.min(Number(e.target.value.replace(/\D/g, '')) || 0, 10_000_000))}
            className={cn(fieldClass, 'pr-10 tabular-nums')} />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-zinc-400">đ</span>
        </div>
        <p className="mt-1 text-[11px] text-zinc-500">Tác giả có ít hơn mức này sẽ được cộng dồn sang tháng sau.</p>
      </div>
    </Dialog>
  );
}

function PayDialog({ row, period, onClose }: { row: MonthlyPayoutRow; period: string; onClose: () => void }) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  const account = row.payoutAccount;
  const pay = () => start(async () => {
    const res = await payMonthlyAction({ hostId: row.hostId, period });
    if (!res.success) { toast.error(res.error); return; }
    toast.success(`Đã ghi nhận ${formatVnd(res.amount ?? row.amount)} cho ${row.name}`);
    onClose();
    router.refresh();
  });
  return (
    <Dialog titleId="monthly-pay-title" title={`Trả thu nhập tháng ${monthLabel(period)}`} icon={<Send />} onClose={onClose}
      footer={<>
        <span className="text-[11px] text-zinc-500">Bấm sau khi đã chuyển khoản xong</span>
        <div className="flex items-center gap-1.5">
          <GhostButton onClick={onClose}>Hủy</GhostButton>
          <PrimaryButton disabled={isPending || !account} onClick={pay}>{isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Đã chuyển xong</PrimaryButton>
        </div>
      </>}>
      <p className="text-sm text-zinc-600 dark:text-slate-300">
        <span className="font-semibold text-zinc-800 dark:text-white">{row.name}</span> nhận <span className="font-semibold text-primary">{formatVnd(row.amount)}</span> cho {row.items.length} khoản
        {row.credit > 0 && <span className="text-zinc-500"> (tổng {formatVnd(row.itemsTotal)}, trừ {formatVnd(Math.min(row.credit, row.itemsTotal))} đã trả lẻ trước đó)</span>}.
        {' '}Bấm xong, các khoản này chuyển sang <span className="font-medium">Đã trả</span>.
      </p>
      {account ? (
        <div className="flex items-center gap-4 rounded-xl border border-zinc-200 dark:border-white/10 p-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- remote VietQR */}
          <img src={vietQrUrl(account, row.amount, memo(period))} alt="QR chuyển khoản cho tác giả" width={120} height={120} className="rounded-lg border border-zinc-200 bg-white p-1" />
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
            <dt className="text-zinc-500">Ngân hàng</dt><dd className="font-semibold">{bankOf(account.bankBin)?.short}</dd>
            <dt className="text-zinc-500">Số TK</dt><dd className="font-semibold tabular-nums">{account.accountNumber}</dd>
            <dt className="text-zinc-500">Chủ TK</dt><dd className="font-semibold">{account.accountName}</dd>
            <dt className="text-zinc-500">Nội dung</dt><dd className="font-semibold">{memo(period)}</dd>
          </dl>
        </div>
      ) : (
        <p className="text-[11px] rounded-lg px-3 py-2 bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">Tác giả chưa thêm tài khoản nhận tiền (menu tài khoản → Thu nhập). Hãy nhắc họ thêm trước khi trả.</p>
      )}
    </Dialog>
  );
}

/** "28/10" in Vietnam time. */
const fmtDay = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });
const SHOWN = 4;

function ItemList({ items }: { items: PayoutItem[] }) {
  const [all, setAll] = useState(false);
  const sorted = [...items].sort((a, b) => a.date.localeCompare(b.date));
  const shown = all ? sorted : sorted.slice(0, SHOWN);
  return (
    <ul className="mt-2 divide-y divide-zinc-100 dark:divide-white/5 rounded-xl bg-zinc-50 dark:bg-white/[0.03] px-3">
      {shown.map(i => (
        <li key={i.id} className="flex items-center justify-between gap-3 py-1.5 text-xs">
          <span className="min-w-0 truncate">
            <span className="tabular-nums text-zinc-500">{fmtDay(i.date)}</span>
            <span className="mx-1.5 inline-block rounded px-1.5 py-px text-[10px] font-semibold bg-white text-zinc-600 dark:bg-white/5 dark:text-slate-300">{i.kind === 'shop' ? 'Sản phẩm' : i.kind === 'donation' ? 'Ủng hộ' : 'Tư vấn'}</span>
            <span className="text-zinc-700 dark:text-slate-200">{i.kind === 'shop' ? i.title : i.counterpart}</span>
            <span className="text-zinc-500"> · {i.kind === 'shop' ? i.counterpart : i.kind === 'donation' ? i.title ?? 'Trang hồ sơ' : i.title ?? 'Buổi tư vấn'}</span>
          </span>
          <span className="shrink-0 tabular-nums font-medium text-zinc-700 dark:text-slate-200">{formatVnd(i.net)}</span>
        </li>
      ))}
      {sorted.length > SHOWN && (
        <li className="py-1.5">
          <button type="button" onClick={() => setAll(v => !v)} className="inline-flex items-center gap-1 text-xs font-medium text-primary">
            <ChevronDown className={cn('w-3.5 h-3.5 transition-transform', all && 'rotate-180')} /> {all ? 'Thu gọn' : `Xem thêm ${sorted.length - SHOWN} khoản`}
          </button>
        </li>
      )}
    </ul>
  );
}

/** One creator in the run: their account, the items this payout covers, the amount and the action. */
function HostGroup({ row, onPay }: { row: MonthlyPayoutRow; onPay: () => void }) {
  return (
    <li className={cn('px-4 py-4', row.paid && 'opacity-70')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-zinc-800 dark:text-white">{row.name}</p>
          <p className="text-xs text-zinc-500">
            {row.payoutAccount ? `${bankOf(row.payoutAccount.bankBin)?.short} · ${row.payoutAccount.accountNumber} · ${row.payoutAccount.accountName}` : <span className="text-amber-600">Chưa có tài khoản nhận tiền</span>}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <p className="text-base font-semibold tabular-nums text-zinc-800 dark:text-white">{formatVnd(row.amount)}</p>
            <p className="text-[11px] text-zinc-500">
              {row.items.length} khoản{row.credit > 0 && !row.paid ? ` · trừ ${formatVnd(Math.min(row.credit, row.itemsTotal))} đã trả lẻ` : ''}
            </p>
          </div>
          {row.paid ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" /> Đã trả {row.paidAt && fmtDay(row.paidAt)}
            </span>
          ) : row.belowMinimum ? (
            <span className="max-w-[9rem] text-right text-[11px] leading-tight text-zinc-500">Dưới mức tối thiểu, cộng sang kỳ sau</span>
          ) : (
            <button type="button" onClick={onPay} disabled={!row.payoutAccount}
              className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-brand text-white text-xs font-semibold disabled:opacity-40">
              <Check className="w-3.5 h-3.5" /> Trả
            </button>
          )}
        </div>
      </div>
      <ItemList items={row.items} />
    </li>
  );
}

function PayAllDialog({ rows, period, total, onClose }: { rows: MonthlyPayoutRow[]; period: string; total: number; onClose: () => void }) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  const pay = () => start(async () => {
    const res = await payAllMonthlyAction({ hostIds: rows.map(r => r.hostId), period });
    if (res.paid > 0) toast.success(`Đã ghi nhận ${res.paid} tác giả, tổng ${formatVnd(res.amount)}`);
    res.errors.forEach(e => toast.error(e));
    onClose();
    router.refresh();
  });
  return (
    <Dialog titleId="pay-all-title" title={`Đã chuyển tất cả kỳ ${monthLabel(period)}?`} icon={<CheckCheck />} onClose={onClose}
      footer={<div className="ml-auto flex items-center gap-1.5">
        <GhostButton onClick={onClose}>Hủy</GhostButton>
        <PrimaryButton disabled={isPending} onClick={pay}>{isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Đánh dấu đã trả {rows.length} tác giả</PrimaryButton>
      </div>}>
      <p className="text-sm text-zinc-600 dark:text-slate-300">
        Dùng sau khi bạn đã chuyển khoản hàng loạt (ví dụ từ file CSV). Hệ thống ghi nhận <span className="font-semibold text-primary">{formatVnd(total)}</span> cho {rows.length} tác giả,
        chuyển các khoản của họ sang <span className="font-medium">Đã trả</span> và gửi email sao kê cho từng người.
      </p>
      <ul className="divide-y divide-zinc-100 dark:divide-white/5 text-sm">
        {rows.map(r => (
          <li key={r.hostId} className="flex justify-between gap-3 py-1.5"><span>{r.name}</span><span className="tabular-nums font-medium">{formatVnd(r.amount)}</span></li>
        ))}
      </ul>
    </Dialog>
  );
}

/** Last month's payout run, grouped by creator: what each is owed and for which items, QR codes, a CSV for bulk transfers, and marking paid. */
export default function MonthlyPayouts({ data }: { data: Data }) {
  const [paying, setPaying] = useState<MonthlyPayoutRow | null>(null);
  const [payingAll, setPayingAll] = useState(false);
  const [editing, setEditing] = useState(false);
  const { period, date, schedule, rows } = data;
  const due = rows.filter(r => !r.paid && !r.belowMinimum);
  const payable = due.filter(r => r.payoutAccount);
  const total = due.reduce((n, r) => n + r.amount, 0);
  const done = rows.filter(r => r.paid);
  const pill = 'inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-zinc-300 dark:border-white/10 text-xs font-semibold text-zinc-700 dark:text-slate-200 hover:border-primary/50';

  return (
    <section className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-white/[0.02] overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 px-4 pt-4 pb-3 border-b border-zinc-100 dark:border-white/5">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-800 dark:text-white"><CalendarClock className="w-4 h-4 text-primary" /> Kỳ trả tháng {monthLabel(period)}</h2>
          <p className="mt-0.5 text-xs text-zinc-500">
            Trả ngày <span className="font-semibold text-zinc-700 dark:text-slate-200">{date}</span> · tối thiểu {formatVnd(schedule.minimum)} ·{' '}
            {due.length > 0 ? <>còn <span className="font-semibold text-zinc-700 dark:text-slate-200">{due.length}</span> tác giả, tổng <span className="font-semibold text-primary">{formatVnd(total)}</span></> : 'không còn ai phải trả'}
            {done.length > 0 && <> · đã trả {done.length}</>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => setEditing(true)} className={pill}><Settings2 className="w-3.5 h-3.5" /> Lịch trả</button>
          {payable.length > 0 && <button type="button" onClick={() => downloadCsv(data)} className={pill}><Download className="w-3.5 h-3.5" /> Tải CSV</button>}
          {payable.length > 1 && (
            <button type="button" onClick={() => setPayingAll(true)} className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-brand text-white text-xs font-semibold">
              <CheckCheck className="w-3.5 h-3.5" /> Đã chuyển tất cả
            </button>
          )}
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="px-4 pb-8 pt-6 text-center text-sm text-zinc-500">Không có khoản nào phải trả đến hết tháng {monthLabel(period)}.</p>
      ) : (
        <ul className="divide-y divide-zinc-100 dark:divide-white/5">
          {rows.map(r => <HostGroup key={r.hostId} row={r} onPay={() => setPaying(r)} />)}
        </ul>
      )}

      {paying && <PayDialog key={paying.hostId} row={paying} period={period} onClose={() => setPaying(null)} />}
      {payingAll && <PayAllDialog rows={payable} period={period} total={payable.reduce((n, r) => n + r.amount, 0)} onClose={() => setPayingAll(false)} />}
      {editing && <ScheduleDialog schedule={schedule} onClose={() => setEditing(false)} />}
    </section>
  );
}
