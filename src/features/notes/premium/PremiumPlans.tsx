'use client';

/*
 * The Sổ note Premium page: what Free keeps and Premium adds, on two sticky notes; the month and year plans; and, once
 * one is picked, the transfer (PaymentPanel, as a donation is paid). The member can leave and come back to it.
 */
import { useState, useTransition } from 'react';
import Link from 'next/link';
import { Check, Loader2, Minus } from 'lucide-react';
import { toast } from 'sonner';
import PaymentPanel from '@/features/consultations/components/PaymentPanel';
import { formatVnd } from '@/features/consultations/lib/payment';
import { PAPER, type PageNoteColor } from '../lib';
import { notesHref } from '../host';
import { cancelNotesOrderAction, createNotesOrderAction, type NotesPendingOrder } from './actions';
import { NOTES_PLANS, yearSavesMonths, type NotesPlanKey } from './plan';

type Plan = { premium: boolean; forever: boolean; until: string | null; lapsed: boolean };

const vnDate = (iso: string) => new Date(iso).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' });

/** What each side has: [what, on Free, on Premium]. */
const FEATURES: [string, string | boolean, string | boolean][] = [
  ['Sổ note: ghi chú, highlight, note viết tay', true, true],
  ['Bảng dán đầu tiên, lưu vào tài khoản', true, true],
  ['Vẽ, viết chữ, thêm hình lên bảng', 'Trên bảng đầu tiên', true],
  ['Thêm bảng mới', false, 'Không giới hạn'],
  ['Bảng trạng thái và bảng lịch', false, true],
  ['Nhiều trang trong một bảng', false, true],
  ['Dán note trên mọi trang Lenote', false, true],
];

function Paper({ color, tilt, children, className = '' }: { color: PageNoteColor; tilt: string; children: React.ReactNode; className?: string }) {
  const p = PAPER[color];
  return (
    <div className={`note-paper note-tilt relative px-6 pb-6 pt-8 shadow-[0_20px_40px_-24px_rgb(0_0_0/0.5)] ${className}`}
      style={{ ['--paper' as string]: p.bg, ['--tape' as string]: p.tape, ['--tilt' as string]: tilt, color: p.ink }}>
      <span className="note-tape" aria-hidden />
      {children}
    </div>
  );
}

function Mark({ value }: { value: string | boolean }) {
  if (value === true) return <Check className="h-4 w-4 shrink-0" strokeWidth={2.4} aria-label="Có" />;
  if (value === false) return <Minus className="h-4 w-4 shrink-0 opacity-40" aria-label="Không" />;
  return <span className="text-[12.5px] font-medium">{value}</span>;
}

export default function PremiumPlans({ base, login, plan, pending: initial }: {
  base: string;
  /** Where to sign in, to come back here. */
  login: string;
  /** The member's plan; none for someone not signed in. */
  plan: Plan | null;
  /** Their order waiting for a transfer, if any. */
  pending: NotesPendingOrder | null;
}) {
  const [pending, setPending] = useState(initial);
  const [picking, setPicking] = useState<NotesPlanKey | null>(null);
  const [isPending, startTransition] = useTransition();

  const choose = (key: NotesPlanKey) => startTransition(async () => {
    setPicking(key);
    const res = await createNotesOrderAction(key);
    setPicking(null);
    if (!res.success) { toast.error(res.error); return; }
    setPending({ id: res.id, plan: res.plan, payment: res.payment });
  });
  const cancel = () => startTransition(async () => {
    if (!pending) return;
    const res = await cancelNotesOrderAction(pending.id);
    if (!res.success) { toast.error(res.error); return; }
    setPending(null);
  });

  const saves = yearSavesMonths();

  return (
    <div className="mx-auto w-full max-w-4xl px-5 pb-24 pt-10 md:px-10">
      <header className="text-center">
        <p className="note-hand text-[22px] text-muted">Sổ note</p>
        <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight md:text-[34px]">👑 Premium</h1>
        <p className="mx-auto mt-3 max-w-lg text-[15px] leading-7 text-muted">
          Bao nhiêu bảng cũng được, bảng trạng thái, lịch, nhiều trang trong một bảng, và note dán trên mọi trang Lenote.
        </p>
      </header>

      {plan && (
        <div className="mx-auto mt-8 max-w-xl rounded-2xl bg-[var(--ui-glass)] px-5 py-4 text-center ring-1 ring-black/5 dark:ring-white/10">
          {plan.forever ? (
            <p className="text-[15px]"><strong>Bạn đã có Premium</strong> cùng tài khoản Lenote Premium, không cần mua thêm.</p>
          ) : plan.premium ? (
            <p className="text-[15px]"><strong>Premium đến {plan.until ? vnDate(plan.until) : '…'}</strong>. Gia hạn thêm, thời gian được cộng nối tiếp.</p>
          ) : plan.lapsed ? (
            <p className="text-[15px]">Premium đã hết hạn. Bảng và note của bạn vẫn được giữ nguyên, gia hạn là mở lại ngay.</p>
          ) : (
            <p className="text-[15px]">Bạn đang dùng bản <strong>Miễn phí</strong>: Sổ note và một bảng dán, lưu vào tài khoản.</p>
          )}
        </div>
      )}

      {/* Free against Premium, on two notes. */}
      <div className="mt-10 grid gap-8 md:grid-cols-2">
        {([['Miễn phí', 'yellow', '-1.2deg', 1], ['Premium', 'purple', '1.2deg', 2]] as const).map(([name, color, tilt, col]) => (
          <Paper key={name} color={color} tilt={tilt}>
            <h2 className="note-hand text-[26px] font-bold leading-none">{name}</h2>
            <ul className="mt-4 space-y-2.5">
              {FEATURES.map(f => (
                <li key={f[0]} className={`flex items-start justify-between gap-3 text-[14px] leading-snug ${f[col] === false ? 'opacity-50' : ''}`}>
                  <span>{f[0]}</span><Mark value={f[col]} />
                </li>
              ))}
            </ul>
          </Paper>
        ))}
      </div>

      {pending ? (
        <section className="mx-auto mt-12 max-w-2xl rounded-2xl bg-[var(--ui-panel)] p-5 ring-1 ring-black/5 md:p-6 dark:ring-white/10" aria-label="Thanh toán">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold">Gói {NOTES_PLANS[pending.plan].name} · {formatVnd(pending.payment.amount)}</h2>
            {!pending.payment.reported && (
              <button type="button" onClick={cancel} disabled={isPending} className="text-[13px] text-muted hover:text-ink disabled:opacity-50">Hủy đơn này</button>
            )}
          </div>
          <p className="mb-4 text-sm text-muted">Chuyển khoản theo thông tin dưới đây. Bạn có thể rời trang này và quay lại sau, đơn vẫn ở đây.</p>
          <PaymentPanel notesOrderId={pending.id} payment={pending.payment}
            onReported={() => setPending(p => p && { ...p, payment: { ...p.payment, reported: true, holdUntil: null } })} />
        </section>
      ) : plan?.forever ? null : (
        <div className="mx-auto mt-12 grid max-w-2xl gap-5 sm:grid-cols-2">
          {(['MONTH', 'YEAR'] as const).map(key => {
            const p = NOTES_PLANS[key];
            const year = key === 'YEAR';
            return (
              <div key={key} className={`relative flex flex-col rounded-2xl bg-[var(--ui-panel)] p-5 ring-1 ${year ? 'ring-2 ring-[var(--color-brand)]' : 'ring-black/5 dark:ring-white/10'}`}>
                {year && saves > 0 && (
                  <span className="absolute -top-3 right-4 rounded-full bg-amber-400 px-2.5 py-0.5 text-[12px] font-semibold text-amber-950">Tiết kiệm {saves} tháng</span>
                )}
                <p className="text-[14px] font-medium text-muted">Gói {p.name}</p>
                <p className="mt-1 text-[28px] font-semibold tabular-nums tracking-tight">{formatVnd(p.price)}<span className="text-[14px] font-normal text-muted">{p.per}</span></p>
                <p className="note-hand mt-1 text-[17px] text-muted">{p.days} ngày Premium{year ? `, chỉ ${formatVnd(Math.round(p.price / 12 / 1000) * 1000)}/tháng` : ''}</p>
                <div className="mt-5">
                  {plan ? (
                    <button type="button" onClick={() => choose(key)} disabled={isPending} className={`ui-pill w-full ${year ? 'ui-pill-primary' : 'ui-pill-glass'}`}>
                      {picking === key && <Loader2 className="h-4 w-4 animate-spin" />}{plan.premium ? 'Gia hạn' : 'Chọn gói'} {p.name.toLowerCase()}
                    </button>
                  ) : (
                    <a href={login} className={`ui-pill w-full ${year ? 'ui-pill-primary' : 'ui-pill-glass'}`}>Đăng nhập để nâng cấp</a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <p className="mx-auto mt-10 max-w-xl text-center text-[13px] leading-6 text-muted">
        Thanh toán bằng chuyển khoản ngân hàng (VietQR). Premium bật tự động khi quản trị viên xác nhận khoản tiền. Hết hạn, bạn quay về bản Miễn phí: bảng và note vẫn được giữ, bảng đầu tiên vẫn dùng như thường.
      </p>
      <p className="mt-4 text-center"><Link href={notesHref(base, '/board')} className="text-[14px] text-muted underline-offset-4 hover:text-ink hover:underline">← Về Bảng note</Link></p>
    </div>
  );
}
