'use client';

import { useState } from 'react';
import { Pencil, Star } from 'lucide-react';
import { ReviewForm, Stars } from '@/features/member/components/MemberReviews';
import { saveSessionReviewAction } from '@/features/member/actions/review';
import type { ConsultationListItem } from '../actions/consultation';

/**
 * Reviews for one finished session: what the other side wrote about the viewer, and the viewer's own
 * review of them (a button until written). Each shows on the reviewed person's profile.
 */
export default function SessionReview({ c }: { c: ConsultationListItem }) {
  const [open, setOpen] = useState(false);
  if (!c.reviewable) return null;
  const asTeacher = c.role === 'host';
  const first = c.other.name.split(' ').slice(-1)[0];

  return (
    <div className="mt-4 space-y-3">
      {c.theirReview && (
        <div className="rounded-2xl bg-ink/[0.035] px-4 py-3 dark:bg-white/[0.05]">
          <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <span className="font-semibold text-ink">{c.other.name}</span> đánh giá bạn <Stars value={c.theirReview.score} />
          </p>
          <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-ink/85">{c.theirReview.comment}</p>
        </div>
      )}

      {open ? (
        <ReviewForm className="!rounded-2xl !p-4 sm:!p-5"
          title={c.myReview ? 'Sửa đánh giá của bạn' : asTeacher ? `Đánh giá học viên ${c.other.name}` : 'Đánh giá buổi học'}
          placeholder={asTeacher
            ? `${first} chuẩn bị câu hỏi thế nào, tiếp thu ra sao? Lời khuyên cho buổi sau…`
            : `Buổi học giúp bạn điều gì? ${first} giải thích có dễ hiểu không?`}
          initial={c.myReview} onDone={() => setOpen(false)}
          save={v => saveSessionReviewAction({ consultationId: c.id, ...v })} />
      ) : c.myReview ? (
        <div className="rounded-2xl border border-primary/20 bg-primary/[0.04] px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <span className="font-semibold text-primary">Bạn đánh giá</span> <Stars value={c.myReview.score} />
            </p>
            <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-ink">
              <Pencil className="h-3.5 w-3.5" /> Sửa
            </button>
          </div>
          <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-ink/85">{c.myReview.comment}</p>
        </div>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="ui-pill ui-pill-glass">
          <Star className="h-4 w-4 text-[#ff9f0a]" /> {asTeacher ? 'Đánh giá học viên' : 'Đánh giá buổi học'}
        </button>
      )}
    </div>
  );
}
