import Link from 'next/link';
import type { ArticleStatus } from '@prisma/client';
import { Copy, ExternalLink, Heart, Sparkles } from 'lucide-react';
import type { PromptRow } from '../actions/manage';

const BADGE: Record<ArticleStatus, [string, string]> = {
  PUBLISHED: ['Đã đăng', 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'],
  PENDING: ['Chờ duyệt', 'bg-amber-400/20 text-amber-800 dark:text-amber-300'],
  REJECTED: ['Chưa duyệt', 'bg-rose-500/15 text-rose-700 dark:text-rose-300'],
  DRAFT: ['Nháp', 'bg-zinc-500/15 text-zinc-700 dark:text-zinc-300'],
  SCHEDULED: ['Hẹn giờ', 'bg-sky-500/15 text-sky-700 dark:text-sky-300'],
};

/** Prompts as rows with their review status: a member's own (/tools/prompts/mine) or all of them (/admin/prompts). */
export default function PromptRowList({ prompts, editHref, showAuthor = false, emptyHint }: {
  prompts: PromptRow[];
  editHref: (id: string) => string;
  showAuthor?: boolean;
  emptyHint: string;
}) {
  if (!prompts.length) {
    return (
      <div className="grid place-items-center rounded-3xl border border-dashed border-zinc-300 px-6 py-16 text-center dark:border-white/15">
        <Sparkles className="mb-3 h-9 w-9 text-zinc-300 dark:text-zinc-600" />
        <p className="font-medium text-zinc-700 dark:text-slate-200">Chưa có prompt nào</p>
        <p className="mt-1 max-w-sm text-sm text-zinc-500">{emptyHint}</p>
      </div>
    );
  }
  return (
    <ul className="divide-y divide-zinc-200 overflow-hidden rounded-3xl border border-zinc-200 bg-white/60 dark:divide-white/10 dark:border-white/10 dark:bg-white/[0.03]">
      {prompts.map(p => (
        <li key={p.id} className="relative flex flex-col gap-1.5 px-5 py-4 transition hover:bg-zinc-50 sm:flex-row sm:items-center sm:gap-4 dark:hover:bg-white/[0.04]">
          <Link href={editHref(p.id)} className="absolute inset-0" aria-label={`Sửa ${p.title}`} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${BADGE[p.status][1]}`}>{BADGE[p.status][0]}</span>
              <p className="truncate font-semibold text-zinc-800 dark:text-slate-100">{p.title}</p>
            </div>
            <p className="mt-1 truncate text-sm text-zinc-500">{p.status === 'REJECTED' && p.reviewNote ? `Lý do: ${p.reviewNote}` : p.description}</p>
          </div>
          <div className="flex shrink-0 items-center gap-4 text-xs text-zinc-500">
            {showAuthor && <span className="truncate">{p.author?.name ?? 'Lenote'}</span>}
            {p.task && <span>{p.task.label}</span>}
            <span>{p.topic?.label ?? 'Không chủ đề'}</span>
            {p.status === 'PUBLISHED' && (
              <>
                <span className="inline-flex items-center gap-1 tabular-nums" title="Lượt thích"><Heart className="h-3 w-3" />{p._count.likes}</span>
                <span className="inline-flex items-center gap-1 tabular-nums" title="Lượt copy"><Copy className="h-3 w-3" />{p.copyCount}</span>
                <a href={`/tools/prompts/${p.slug}`} target="_blank" rel="noreferrer" className="relative z-[1] inline-flex items-center gap-0.5 hover:text-primary">
                  Xem <ExternalLink className="h-3 w-3" />
                </a>
              </>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
