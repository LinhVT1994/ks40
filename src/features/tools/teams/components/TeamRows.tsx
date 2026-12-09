import Link from 'next/link';
import type { ArticleStatus } from '@prisma/client';
import { AlertCircle, ArrowUpRight, Copy, PenLine, Users } from 'lucide-react';
import { MY_STATUS } from '@/features/tools/prompts/components/MyPromptCard';
import type { TeamRow } from '../actions/manage';
import { botColor } from '../lib/colors';

/* A team with its review status: as a card on a member's own page (/tools/teams/mine), as a row for admins. */

const ACTION: Record<ArticleStatus, string> = { PUBLISHED: 'Sửa', PENDING: 'Xem lại', REJECTED: 'Sửa và gửi lại', DRAFT: 'Làm tiếp', SCHEDULED: 'Sửa' };

function Bots({ team, size = 'h-7 w-7' }: { team: TeamRow; size?: string }) {
  return (
    <span className="flex -space-x-1.5">
      {team.members.slice(0, 6).map((m, i) => (
        <span key={i} title={m.name} className={`flex ${size} items-center justify-center rounded-lg text-[11px] font-semibold text-white ring-2 ring-white dark:ring-zinc-900 ${botColor(i).bg}`}>{i + 1}</span>
      ))}
    </span>
  );
}

export function MyTeamCard({ team: t }: { team: TeamRow }) {
  const st = MY_STATUS[t.status];
  return (
    <li className={`group relative flex flex-col rounded-3xl border bg-white/70 p-5 transition hover:-translate-y-0.5 hover:shadow-[0_20px_44px_-28px_rgb(15_23_42/0.35)] dark:bg-white/[0.03] ${
      t.status === 'REJECTED' ? 'border-rose-200 dark:border-rose-500/25' : 'border-line'}`}>
      <Link href={`/tools/teams/mine/${t.id}`} className="absolute inset-0 z-[1] rounded-[inherit]" aria-label={`${ACTION[t.status]}: ${t.name}`} />
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold ${st.pill}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${st.dot} ${t.status === 'PENDING' ? 'animate-pulse' : ''}`} />{st.label}
        </span>
        <Bots team={t} />
      </div>
      <h3 className="mt-4 line-clamp-2 text-[17px] font-semibold leading-tight tracking-tight text-ink group-hover:text-primary">{t.name || 'Chưa đặt tên'}</h3>
      <p className="mt-1.5 line-clamp-2 text-sm leading-snug text-muted">{t.description || 'Chưa có mô tả.'}</p>
      {t.status === 'REJECTED' && t.reviewNote && (
        <div className="mt-4 flex gap-2 rounded-2xl bg-rose-50 p-3 text-[13px] leading-snug text-rose-800 dark:bg-rose-500/10 dark:text-rose-200">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <p className="line-clamp-3"><span className="font-semibold">Admin góp ý:</span> {t.reviewNote}</p>
        </div>
      )}
      <div className="min-h-4 flex-1" />
      <div className="flex items-center justify-between gap-3 border-t border-line/60 pt-3.5 text-xs text-muted">
        <span className="tabular-nums">{t.members.length} bot{t.status === 'PUBLISHED' ? <> · <Copy className="inline h-3 w-3" /> {t.copyCount}</> : null}</span>
        <span className="flex items-center gap-3">
          {t.status === 'PUBLISHED' && (
            <Link href={`/tools/teams/${t.slug}`} className="relative z-[2] inline-flex items-center gap-0.5 font-medium hover:text-primary">Xem<ArrowUpRight className="h-3.5 w-3.5" /></Link>
          )}
          <span className={`inline-flex items-center gap-1 font-medium ${t.status === 'REJECTED' ? 'text-rose-600 dark:text-rose-300' : 'text-primary'}`}>
            <PenLine className="h-3.5 w-3.5" />{ACTION[t.status]}
          </span>
        </span>
      </div>
    </li>
  );
}

/** Every team as rows, for /admin/teams. */
export function TeamRowList({ teams }: { teams: TeamRow[] }) {
  if (!teams.length) {
    return (
      <div className="grid place-items-center rounded-3xl border border-dashed border-zinc-300 px-6 py-16 text-center dark:border-white/15">
        <Users className="mb-3 h-9 w-9 text-zinc-300 dark:text-zinc-600" />
        <p className="font-medium text-zinc-700 dark:text-slate-200">Chưa có đội nào</p>
        <p className="mt-1 max-w-sm text-sm text-zinc-500">Bấm “Tạo đội”, hoặc đợi thành viên gửi đội của họ.</p>
      </div>
    );
  }
  return (
    <ul className="divide-y divide-zinc-200 overflow-hidden rounded-3xl border border-zinc-200 bg-white/60 dark:divide-white/10 dark:border-white/10 dark:bg-white/[0.03]">
      {teams.map(t => (
        <li key={t.id} className="relative flex flex-col gap-2 px-5 py-4 transition hover:bg-zinc-50 sm:flex-row sm:items-center sm:gap-4 dark:hover:bg-white/[0.04]">
          <Link href={`/admin/teams/${t.id}/edit`} className="absolute inset-0" aria-label={`Sửa ${t.name}`} />
          <Bots team={t} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${MY_STATUS[t.status].pill}`}>{MY_STATUS[t.status].label}</span>
              <p className="truncate font-semibold text-zinc-800 dark:text-slate-100">{t.name}</p>
            </div>
            <p className="mt-1 truncate text-sm text-zinc-500">{t.status === 'REJECTED' && t.reviewNote ? `Lý do: ${t.reviewNote}` : t.description}</p>
          </div>
          <div className="flex shrink-0 items-center gap-4 text-xs text-zinc-500">
            <span className="truncate">{t.author?.name ?? 'Lenote'}</span>
            <span>{t.topic?.label ?? 'Không chủ đề'}</span>
            {t.status === 'PUBLISHED' && (
              <>
                <span className="inline-flex items-center gap-1 tabular-nums" title="Lượt dùng"><Copy className="h-3 w-3" />{t.copyCount}</span>
                <a href={`/tools/teams/${t.slug}`} target="_blank" rel="noreferrer" className="relative z-[1] inline-flex items-center gap-0.5 hover:text-primary">Xem <ArrowUpRight className="h-3 w-3" /></a>
              </>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
