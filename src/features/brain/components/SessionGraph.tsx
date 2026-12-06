import Link from 'next/link';
import { GitBranch, GitMerge } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { TimelineBranch, TimelineRow } from '../lib/timeline';
import { TIMELINE_LIMITS } from '../lib/timeline';
import { fmtAgo, fmtCount, fmtDateTime } from './format';

/* A project's sessions as a git-style graph: one row per commit, lanes drawn in an SVG on the left. */

const ROW = 60;
const GAP = 20;
// No red or amber: those mean ERROR and WARN.
const PALETTE = ['#8b5cf6', '#10b981', '#06b6d4', '#ec4899', '#6366f1', '#84cc16', '#14b8a6', '#a855f7'];
const ALERT = { ERROR: '#ef4444', WARN: '#f59e0b' };
const MAIN = 'var(--color-primary)';

const x = (lane: number) => 14 + lane * GAP;
const y = (row: number) => row * ROW + ROW / 2;
/** A vertical S-curve between two points, like git's lane changes. */
const curve = (x1: number, y1: number, x2: number, y2: number) => {
  const m = (y1 + y2) / 2;
  return `M${x1} ${y1} C${x1} ${m} ${x2} ${m} ${x2} ${y2}`;
};

type Props = { rows: TimelineRow[]; branches: TimelineBranch[]; lanes: number; more: boolean; base: string };

export default function SessionGraph({ rows, branches, lanes, more, base }: Props) {
  const H = rows.length * ROW;
  const W = x(lanes - 1) + 16;
  const byKey = new Map(branches.map(b => [b.session, b]));
  const color = (session: string | null) => (session ? PALETTE[byKey.get(session)!.color % PALETTE.length] : MAIN);
  const name = (session: string) => byKey.get(session)?.title ?? session;
  const sessionHref = (session: string) => `${base}/sessions/${encodeURIComponent(session)}`;

  return (
    <div className="ui-panel overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-b border-line px-4 py-3 text-xs text-zinc-500">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-primary" /> Dự án (dữ liệu chung)</span>
        <span className="flex items-center gap-1.5"><GitBranch className="h-3.5 w-3.5 text-violet-500" /> Phiên tách nhánh khi bắt đầu</span>
        <span className="flex items-center gap-1.5"><GitMerge className="h-3.5 w-3.5 text-primary" /> gộp lại khi kết thúc</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-red-500" /> Lỗi · <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Cảnh báo</span>
      </div>

      <div className="relative overflow-x-auto">
        <svg width={W} height={H} className="absolute left-2 top-0" aria-hidden>
          <line x1={x(0)} y1={y(0)} x2={x(0)} y2={H} stroke={MAIN} strokeWidth={2.5} strokeLinecap="round" />
          {branches.map(b => {
            const c = PALETTE[b.color % PALETTE.length], bx = x(b.lane);
            const top = b.first !== null ? y(b.first) : y(b.merge!) + ROW * 0.6;
            const bottom = b.start !== null ? y(b.start) : H;
            return (
              <g key={b.session} stroke={c} strokeWidth={2} fill="none" strokeLinecap="round">
                <line x1={bx} y1={top} x2={bx} y2={bottom} />
                {b.merge !== null && <path d={curve(bx, top, x(0), y(b.merge))} />}
                {b.start !== null && <path d={curve(bx, bottom, x(0), Math.min(H, bottom + ROW * 0.75))} />}
                {b.open && b.first !== null && <line x1={bx} y1={top} x2={bx} y2={Math.max(0, top - ROW * 0.45)} strokeDasharray="2 4" />}
              </g>
            );
          })}
          {rows.map((r, i) => {
            const cx = x(r.lane), cy = y(i);
            if (r.type === 'alert') return <circle key={r.id} cx={cx} cy={cy} r={5.5} fill={ALERT[r.level]} className="stroke-white dark:stroke-zinc-900" strokeWidth={2} />;
            if (r.type === 'start') return <circle key={r.id} cx={cx} cy={cy} r={4.5} stroke={color(r.session)} strokeWidth={2} className="fill-white dark:fill-zinc-900" />;
            if (r.type === 'end') return <circle key={r.id} cx={cx} cy={cy} r={5.5} stroke={MAIN} strokeWidth={2.5} className="fill-white dark:fill-zinc-900" />;
            return <circle key={r.id} cx={cx} cy={cy} r={r.session ? 5 : 6} fill={color(r.session)} className="stroke-white dark:stroke-zinc-900" strokeWidth={2} />;
          })}
        </svg>

        <ol style={{ paddingLeft: W + 16 }}>
          {rows.map((r, i) => {
            const b = r.session ? byKey.get(r.session) : undefined;
            const chip = r.session && (
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color(r.session) }} />
                <span className="truncate">{name(r.session)}</span>
              </span>
            );
            const time = <time dateTime={r.at.toISOString()} title={fmtDateTime(r.at)} className="shrink-0 tabular-nums">{fmtAgo(r.at)}</time>;
            const href = r.type === 'alert'
              ? `${base}?tab=logs${r.session ? `&session=${encodeURIComponent(r.session)}` : ''}`
              : r.session ? sessionHref(r.session) : `${base}?tab=data`;

            let title: React.ReactNode, meta: React.ReactNode;
            if (r.type === 'commit') {
              title = r.text ?? (r.kinds.length ? r.kinds.map(k => k.kind).join(', ') : 'Bản ghi');
              meta = <>{chip ?? <span>Dự án</span>}<span className="shrink-0">· {fmtCount(r.count)} bản ghi{r.kinds.length > 0 && ` (${r.kinds.map(k => `${k.kind} ${k.count}`).join(', ')})`}</span></>;
            } else if (r.type === 'alert') {
              title = <><span className={cn('mr-2 rounded px-1.5 py-0.5 align-[1px] text-[10px] font-bold uppercase', r.level === 'ERROR' ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300' : 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300')}>{r.level === 'ERROR' ? 'lỗi' : 'cảnh báo'}</span>{r.message}</>;
              meta = <>{chip ?? <span>Dự án</span>}{r.source && <span className="shrink-0 font-mono">· {r.source}</span>}</>;
            } else if (r.type === 'start') {
              title = <>Bắt đầu phiên <span className="font-semibold">{name(r.session)}</span></>;
              meta = <span className="truncate font-mono">{r.session}</span>;
            } else {
              title = <>Kết thúc phiên <span className="font-semibold">{name(r.session)}</span>, gộp vào dự án</>;
              meta = chip;
            }

            return (
              <li key={r.id} style={{ height: ROW }} className="border-b border-line/60 last:border-0">
                <Link href={href} className="flex h-full items-center gap-3 pr-4 hover:bg-zinc-500/5">
                  <span className="min-w-0 flex-1">
                    <span className={cn('flex items-center gap-2 text-sm', r.type === 'start' || r.type === 'end' ? 'text-zinc-500' : 'text-zinc-800 dark:text-slate-100')}>
                      <span className="truncate">{title}</span>
                      {b?.open && b.first === i && <span className="shrink-0 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">đang mở</span>}
                    </span>
                    <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-zinc-500">{meta}</span>
                  </span>
                  <span className="text-xs text-zinc-500">{time}</span>
                </Link>
              </li>
            );
          })}
        </ol>
      </div>

      {more && (
        <p className="border-t border-line px-4 py-3 text-xs text-zinc-500">
          Chỉ vẽ {TIMELINE_LIMITS.rows} mốc gần nhất. Xem đầy đủ ở tab Phiên chat và Nhật ký.
        </p>
      )}
    </div>
  );
}
