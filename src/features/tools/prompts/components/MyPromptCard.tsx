import Link from 'next/link';
import type { ArticleStatus } from '@prisma/client';
import { AlertCircle, ArrowUpRight, Copy, Heart, PenLine } from 'lucide-react';
import type { PromptRow } from '../actions/manage';

/* A member's own prompt on /tools/prompts/mine: its review status, what to do next, and how it is doing once published. */

export const MY_STATUS: Record<ArticleStatus, { label: string; dot: string; pill: string }> = {
  PUBLISHED: { label: 'Đã đăng', dot: 'bg-emerald-500', pill: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' },
  PENDING: { label: 'Chờ duyệt', dot: 'bg-amber-400', pill: 'bg-amber-400/15 text-amber-800 dark:text-amber-300' },
  REJECTED: { label: 'Cần sửa', dot: 'bg-rose-500', pill: 'bg-rose-500/10 text-rose-700 dark:text-rose-300' },
  DRAFT: { label: 'Nháp', dot: 'bg-zinc-400', pill: 'bg-zinc-500/10 text-zinc-600 dark:text-zinc-300' },
  SCHEDULED: { label: 'Hẹn giờ', dot: 'bg-sky-500', pill: 'bg-sky-500/10 text-sky-700 dark:text-sky-300' },
};

function timeAgo(date: Date) {
  const s = Math.max(0, (Date.now() - date.getTime()) / 1000);
  if (s < 60) return 'vừa xong';
  if (s < 3600) return `${Math.floor(s / 60)} phút trước`;
  if (s < 86400) return `${Math.floor(s / 3600)} giờ trước`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} ngày trước`;
  return date.toLocaleDateString('vi-VN');
}

const ACTION: Record<ArticleStatus, string> = {
  PUBLISHED: 'Sửa', PENDING: 'Xem lại', REJECTED: 'Sửa và gửi lại', DRAFT: 'Viết tiếp', SCHEDULED: 'Sửa',
};

export default function MyPromptCard({ prompt: p }: { prompt: PromptRow }) {
  const st = MY_STATUS[p.status];
  const edit = `/tools/prompts/mine/${p.id}`;
  return (
    <li className={`group relative flex flex-col rounded-3xl border bg-white/70 p-5 transition hover:-translate-y-0.5 hover:shadow-[0_20px_44px_-28px_rgb(15_23_42/0.35)] dark:bg-white/[0.03] ${
      p.status === 'REJECTED' ? 'border-rose-200 dark:border-rose-500/25' : 'border-line'}`}>
      <Link href={edit} className="absolute inset-0 z-[1] rounded-[inherit]" aria-label={`${ACTION[p.status]}: ${p.title}`} />

      <div className="flex items-center justify-between gap-3 text-xs">
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold ${st.pill}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${st.dot} ${p.status === 'PENDING' ? 'animate-pulse' : ''}`} />{st.label}
        </span>
        <span className="text-muted" title={p.updatedAt.toLocaleString('vi-VN')} suppressHydrationWarning>Sửa {timeAgo(p.updatedAt)}</span>
      </div>

      <h3 className="mt-4 line-clamp-2 text-[17px] font-semibold leading-tight tracking-tight text-ink group-hover:text-primary">{p.title || 'Chưa đặt tên'}</h3>
      <p className="mt-1.5 line-clamp-2 text-sm leading-snug text-muted">{p.description || 'Chưa có mô tả.'}</p>

      {p.status === 'REJECTED' && p.reviewNote && (
        <div className="mt-4 flex gap-2 rounded-2xl bg-rose-50 p-3 text-[13px] leading-snug text-rose-800 dark:bg-rose-500/10 dark:text-rose-200">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <p className="line-clamp-3"><span className="font-semibold">Admin góp ý:</span> {p.reviewNote}</p>
        </div>
      )}
      {p.status === 'PENDING' && (
        <p className="mt-4 rounded-2xl bg-amber-50/80 px-3 py-2.5 text-[13px] text-amber-800 dark:bg-amber-400/[0.07] dark:text-amber-200">
          Admin sẽ duyệt sớm. Prompt hiện trong thư viện ngay sau khi được duyệt.
        </p>
      )}

      {(p.task || p.topic) && (
        <p className="mt-4 flex flex-wrap items-center gap-1.5 text-xs">
          {p.task && <span className="rounded-full bg-primary/10 px-2.5 py-0.5 font-medium text-primary">{p.task.label}</span>}
          {p.topic && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-ink/[0.05] px-2.5 py-0.5 text-ink/75 dark:bg-white/[0.08]">
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: p.topic.color ?? '#64748b' }} />{p.topic.label}
            </span>
          )}
        </p>
      )}

      <div className="min-h-4 flex-1" />
      <div className="flex items-center justify-between gap-3 border-t border-line/60 pt-3.5 text-xs text-muted">
        {p.status === 'PUBLISHED' ? (
          <span className="flex items-center gap-3 tabular-nums">
            <span className="inline-flex items-center gap-1" title="Lượt thích"><Heart className="h-3.5 w-3.5" />{p._count.likes}</span>
            <span className="inline-flex items-center gap-1" title="Lượt dùng"><Copy className="h-3.5 w-3.5" />{p.copyCount}</span>
          </span>
        ) : <span />}
        <span className="flex items-center gap-3">
          {p.status === 'PUBLISHED' && (
            <Link href={`/tools/prompts/${p.slug}`} className="relative z-[2] inline-flex items-center gap-0.5 font-medium hover:text-primary">
              Xem<ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          )}
          <span className={`inline-flex items-center gap-1 font-medium ${p.status === 'REJECTED' ? 'text-rose-600 dark:text-rose-300' : 'text-primary'}`}>
            <PenLine className="h-3.5 w-3.5" />{ACTION[p.status]}
          </span>
        </span>
      </div>
    </li>
  );
}
