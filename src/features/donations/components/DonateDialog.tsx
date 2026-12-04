'use client';

import { useEffect, useId, useState, useTransition } from 'react';
import { HandHeart, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, FieldLabel, GhostButton, PrimaryButton, fieldClass } from '@/features/consultations/components/dialog-ui';
import PaymentPanel from '@/features/consultations/components/PaymentPanel';
import { formatVnd } from '@/features/consultations/lib/payment';
import { cancelDonationAction, createDonationAction, getPendingDonationAction, type DonationPayment } from '../actions/donate';
import { DONATION_MAX, DONATION_MESSAGE_MAX, DONATION_MIN, DONATION_PRESETS, checkDonationAmount } from '../lib/donation';
import { cn } from '@/lib/utils';

const short = (n: number) => `${n / 1000}k`;

/**
 * Choose an amount and a note, then pay by transfer (VietQR). A donation already waiting for this
 * reader's transfer to the same author opens straight on its payment step.
 */
export default function DonateDialog({ recipientId, recipientName, articleId, onClose }: {
  recipientId: string;
  recipientName: string;
  articleId?: string;
  onClose: () => void;
}) {
  const titleId = useId();
  const [amount, setAmount] = useState<number>(DONATION_PRESETS[1]);
  const [custom, setCustom] = useState('');
  const [message, setMessage] = useState('');
  const [anonymous, setAnonymous] = useState(false);
  const [pending, setPending] = useState<{ id: string; payment: DonationPayment } | null>(null);
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    let live = true;
    getPendingDonationAction(recipientId).then(p => { if (live) { setPending(p); setLoading(false); } }).catch(() => live && setLoading(false));
    return () => { live = false; };
  }, [recipientId]);

  const value = custom ? Number(custom.replace(/\D/g, '')) * 1000 : amount;
  const check = checkDonationAmount(value);

  const submit = () => startTransition(async () => {
    if (!check.ok) { toast.error(check.error); return; }
    const res = await createDonationAction({ recipientId, articleId, amount: check.amount, message, anonymous });
    if (!res.success) { toast.error(res.error); return; }
    setPending({ id: res.id, payment: res.payment });
  });

  const cancel = () => startTransition(async () => {
    if (!pending) return;
    const res = await cancelDonationAction(pending.id);
    if (!res.success) { toast.error(res.error); return; }
    setPending(null);
  });

  const title = <>Ủng hộ {recipientName}</>;

  if (loading) {
    return (
      <Dialog titleId={titleId} title={title} icon={<HandHeart />} onClose={onClose} footer={<span />}>
        <div className="flex justify-center py-10"><Loader2 className="w-5 h-5 animate-spin text-zinc-400" /></div>
      </Dialog>
    );
  }

  if (pending) {
    return (
      <Dialog titleId={titleId} title={title} icon={<HandHeart />} onClose={onClose} size="lg"
        footer={<>
          {!pending.payment.reported ? <GhostButton onClick={cancel} disabled={isPending}>Hủy khoản này</GhostButton> : <span />}
          <GhostButton onClick={onClose}>Đóng</GhostButton>
        </>}>
        <p className="text-sm text-zinc-600 dark:text-slate-300">Chuyển <strong>{formatVnd(pending.payment.amount)}</strong> theo thông tin dưới đây. Bạn có thể đóng cửa sổ này và mở lại sau.</p>
        <PaymentPanel donationId={pending.id} payment={pending.payment} onReported={() => setPending(p => p && { ...p, payment: { ...p.payment, reported: true, holdUntil: null } })} />
      </Dialog>
    );
  }

  return (
    <Dialog titleId={titleId} title={title} icon={<HandHeart />} onClose={onClose}
      footer={<>
        <GhostButton onClick={onClose}>Để sau</GhostButton>
        <PrimaryButton onClick={submit} disabled={isPending || !check.ok}>
          {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <HandHeart className="w-4 h-4" />}
          Ủng hộ {check.ok ? formatVnd(check.amount) : ''}
        </PrimaryButton>
      </>}>
      <p className="text-sm text-zinc-600 dark:text-slate-300 leading-relaxed">Thấy bài viết có ích? Một ly cà phê giúp {recipientName} có thêm động lực viết tiếp.</p>

      <div>
        <FieldLabel>Số tiền</FieldLabel>
        <div role="group" aria-label="Chọn số tiền" className="grid grid-cols-4 gap-1.5">
          {DONATION_PRESETS.map(p => {
            const on = !custom && amount === p;
            return (
              <button key={p} type="button" aria-pressed={on} onClick={() => { setAmount(p); setCustom(''); }}
                className={cn('h-10 rounded-lg border text-sm font-semibold tabular-nums transition-colors',
                  on ? 'border-primary bg-primary/10 text-primary' : 'border-zinc-200 dark:border-white/10 bg-white dark:bg-black/20 text-zinc-600 dark:text-slate-300 hover:border-primary/40')}>
                {short(p)}
              </button>
            );
          })}
        </div>
        <div className="relative mt-2">
          <input inputMode="numeric" value={custom} onChange={e => setCustom(e.target.value.replace(/\D/g, '').slice(0, 4))}
            placeholder="Số khác" aria-label="Số tiền khác, đơn vị nghìn đồng" className={cn(fieldClass, 'pr-20 tabular-nums')} />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-zinc-400">.000 đồng</span>
        </div>
        <p className={cn('mt-1 text-[11px]', custom && !check.ok ? 'text-rose-600' : 'text-zinc-400')}>
          {custom && !check.ok ? check.error : `Từ ${formatVnd(DONATION_MIN)} đến ${formatVnd(DONATION_MAX)}`}
        </p>
      </div>

      <div>
        <FieldLabel htmlFor={`${titleId}-msg`} hint="không bắt buộc">Lời nhắn</FieldLabel>
        <textarea id={`${titleId}-msg`} value={message} onChange={e => setMessage(e.target.value.slice(0, DONATION_MESSAGE_MAX))} rows={3}
          placeholder="Cảm ơn bài viết của bạn…" className={cn(fieldClass, 'h-auto py-2 resize-none')} />
      </div>

      <label className="flex items-center gap-2 text-sm text-zinc-600 dark:text-slate-300 cursor-pointer select-none">
        <input type="checkbox" checked={anonymous} onChange={e => setAnonymous(e.target.checked)} className="h-4 w-4 accent-[var(--color-primary)]" />
        Ẩn tên tôi với tác giả
      </label>
    </Dialog>
  );
}
