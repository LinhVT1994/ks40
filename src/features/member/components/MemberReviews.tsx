'use client';

import { useState, useTransition } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2, Pencil, Star, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import EmptyState from '@/components/shared/EmptyState';
import { deleteMemberReviewAction, saveMemberReviewAction } from '../actions/review';
import type { MemberReviewItem, MemberReviewSummary } from '../server/reviews';

const MIN = 10;
const MAX = 1000;
export const SCORE_LABEL = ['', 'Tệ', 'Chưa tốt', 'Ổn', 'Tốt', 'Tuyệt vời'];

export function Stars({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-0.5', className)} aria-label={`${value} trên 5 sao`}>
      {[1, 2, 3, 4, 5].map(i => (
        <Star key={i} className={cn('h-3.5 w-3.5', i <= Math.round(value) ? 'fill-[#ff9f0a] text-[#ff9f0a]' : 'fill-ink/10 text-transparent')} />
      ))}
    </span>
  );
}

const date = (iso: string) => new Date(iso).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });

/** 1–5 star picker with hover preview and a word for the score. */
export function StarInput({ value, onChange, size = 'h-7 w-7' }: { value: number; onChange: (v: number) => void; size?: string }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div className="flex items-center gap-3">
      <div className="flex" role="radiogroup" aria-label="Số sao" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map(i => (
          <button key={i} type="button" role="radio" aria-checked={value === i} aria-label={`${i} sao`}
            onClick={() => onChange(i)} onMouseEnter={() => setHover(i)} className="p-0.5">
            <Star className={cn(size, 'transition-colors', i <= shown ? 'fill-[#ff9f0a] text-[#ff9f0a]' : 'fill-ink/10 text-transparent')} />
          </button>
        ))}
      </div>
      <span className="text-sm text-muted">{SCORE_LABEL[shown] || 'Chọn số sao'}</span>
    </div>
  );
}

/** Stars + comment form; `save` does the server call. */
export function ReviewForm({ title, placeholder, initial, save, onDone, className }: {
  title: string; placeholder: string; initial: { score: number; comment: string } | null;
  save: (v: { score: number; comment: string }) => Promise<{ success: boolean; error?: string }>;
  onDone: () => void; className?: string;
}) {
  const router = useRouter();
  const [score, setScore] = useState(initial?.score ?? 0);
  const [comment, setComment] = useState(initial?.comment ?? '');
  const [pending, start] = useTransition();
  const len = comment.trim().length;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const res = await save({ score, comment });
      if (!res.success) { toast.error(res.error ?? 'Đã có lỗi xảy ra'); return; }
      toast.success(initial ? 'Đã cập nhật đánh giá' : 'Cảm ơn bạn đã đánh giá');
      onDone();
      router.refresh();
    });
  };

  return (
    <form onSubmit={submit} className={cn('ui-glass rounded-3xl p-5 sm:p-6', className)}>
      <p className="text-[15px] font-semibold text-ink">{title}</p>
      <div className="mt-3"><StarInput value={score} onChange={setScore} /></div>
      <textarea value={comment} onChange={e => setComment(e.target.value)} maxLength={MAX} rows={4}
        placeholder={placeholder} aria-label="Nhận xét"
        className="mt-4 w-full resize-none rounded-2xl border border-black/15 bg-white px-4 py-3 text-[15px] text-ink outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/15 dark:border-white/20 dark:bg-white/5" />
      <div className="mt-3 flex items-center justify-between gap-3">
        <span className="text-xs text-muted tabular-nums">{len < MIN ? `Tối thiểu ${MIN} ký tự` : `${len}/${MAX}`}</span>
        <div className="flex gap-2">
          <button type="button" onClick={onDone} className={cn('ui-pill ui-pill-glass', !initial && 'hidden')}>Huỷ</button>
          <button type="submit" disabled={pending || !score || len < MIN} className="ui-pill ui-pill-primary disabled:pointer-events-none disabled:opacity-50">
            {pending && <Loader2 className="h-4 w-4 animate-spin" />} {initial ? 'Lưu' : 'Gửi đánh giá'}
          </button>
        </div>
      </div>
    </form>
  );
}

const shortDate = (iso: string) => new Date(iso).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
const contextLabel = (c: MemberReviewItem['context']) =>
  c.kind === 'buyer' ? 'Đã mua sản phẩm'
  : `${c.kind === 'student' ? 'Học viên' : 'Người tư vấn'} · buổi ${shortDate(c.date)}${c.packageName ? ` · ${c.packageName}` : ''}`;

/** Star summary, the viewer's own review or the form, then everyone's reviews. */
export default function MemberReviews({ subjectId, subjectName, summary, viewerId }: {
  subjectId: string; subjectName: string; summary: MemberReviewSummary; viewerId?: string;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  const { average, count, distribution, reviews, mine, access } = summary;

  const remove = () => {
    if (!confirm('Xoá đánh giá của bạn?')) return;
    start(async () => {
      const res = await deleteMemberReviewAction(subjectId);
      if (!res.success) { toast.error(res.error); return; }
      toast.success('Đã xoá đánh giá');
      router.refresh();
    });
  };

  return (
    <section className="space-y-6">
      <h2 className="sr-only">Đánh giá ({count})</h2>

      {count > 0 && (
        <div className="ui-glass flex flex-col gap-6 rounded-3xl p-6 sm:flex-row sm:items-center">
          <div className="shrink-0 text-center sm:w-40">
            <p className="text-5xl font-semibold tracking-[-0.03em] text-ink tabular-nums">{average.toFixed(1)}</p>
            <Stars value={average} className="mt-2" />
            <p className="mt-1 text-sm text-muted">{count} đánh giá</p>
          </div>
          <ul className="flex-1 space-y-1.5">
            {[5, 4, 3, 2, 1].map(s => {
              const n = distribution[s - 1];
              return (
                <li key={s} className="flex items-center gap-3 text-xs text-muted">
                  <span className="w-6 tabular-nums">{s}★</span>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink/[0.07]">
                    <span className="block h-full rounded-full bg-[#ff9f0a]" style={{ width: `${count ? (n / count) * 100 : 0}%` }} />
                  </span>
                  <span className="w-6 text-right tabular-nums">{n}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {access === 'ok' && (!mine || editing) && (
        <ReviewForm title={mine ? 'Sửa đánh giá của bạn' : 'Đánh giá sản phẩm của ' + subjectName} initial={mine} onDone={() => setEditing(false)}
          placeholder="Sản phẩm giúp được bạn điều gì? Điều gì có thể tốt hơn?"
          save={v => saveMemberReviewAction({ subjectId, ...v })} />
      )}
      {access === 'signed_out' && (
        <p className="ui-glass rounded-2xl px-5 py-4 text-sm text-muted">
          <Link href="/login" className="ui-link">Đăng nhập</Link> để đánh giá sau khi bạn được {subjectName} tư vấn hoặc mua sản phẩm của họ.
        </p>
      )}
      {access === 'session' && (
        <p className="ui-glass rounded-2xl px-5 py-4 text-sm text-muted">
          Bạn có buổi tư vấn với {subjectName} chưa đánh giá. <Link href="/consultations" className="ui-link">Đánh giá trong Lịch tư vấn ›</Link>
        </p>
      )}
      {access === 'not_customer' && (
        <p className="ui-glass rounded-2xl px-5 py-4 text-sm text-muted">
          Bạn có thể đánh giá {subjectName} sau khi có buổi tư vấn với họ hoặc mua một sản phẩm của họ.
        </p>
      )}

      {count === 0 ? (
        <EmptyState art="comment" title="Chưa có đánh giá" description={`Nhận xét sau các buổi tư vấn và từ người mua sản phẩm của ${subjectName} sẽ hiện ở đây.`} />
      ) : (
        <ul className="space-y-3">
          {reviews.map(r => {
            const own = r.authorId === viewerId;
            const editable = own && r.context.kind === 'buyer';
            if (editable && editing) return null;
            return (
              <li key={r.authorId} className={cn('ui-glass rounded-3xl p-5', own && 'ring-1 ring-primary/30')}>
                <div className="flex items-start gap-3">
                  <Link href={`/@${r.author.username ?? r.authorId}`} className="relative h-10 w-10 shrink-0 overflow-hidden rounded-full bg-ink/[0.06]">
                    {r.author.image
                      ? <Image src={r.author.image} alt="" fill unoptimized sizes="40px" className="object-cover" />
                      : <span className="flex h-full w-full items-center justify-center text-sm font-semibold text-muted">{r.author.name.slice(0, 1).toUpperCase()}</span>}
                  </Link>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <Link href={`/@${r.author.username ?? r.authorId}`} className="truncate text-[15px] font-semibold text-ink hover:underline">{r.author.name}</Link>
                      {own && <span className="text-xs font-medium text-primary">Đánh giá của bạn</span>}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-xs text-muted">
                      <Stars value={r.score} />
                      <span>{date(r.createdAt)}{r.updatedAt.slice(0, 16) !== r.createdAt.slice(0, 16) && ' · đã sửa'}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-muted">{contextLabel(r.context)}</p>
                  </div>
                  {editable && (
                    <div className="flex shrink-0 gap-1">
                      <button type="button" onClick={() => setEditing(true)} aria-label="Sửa đánh giá" className="rounded-full p-2 text-muted hover:bg-ink/[0.06] hover:text-ink"><Pencil className="h-4 w-4" /></button>
                      <button type="button" onClick={remove} disabled={pending} aria-label="Xoá đánh giá" className="rounded-full p-2 text-muted hover:bg-ink/[0.06] hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                    </div>
                  )}
                </div>
                <p className="mt-3 whitespace-pre-line text-[15px] leading-relaxed text-ink/85">{r.comment}</p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
