'use client';

import { useState } from 'react';
import { formatVnd } from '../lib/payment';
import type { MonthEarnings } from '../lib/earnings';
import { cn } from '@/lib/utils';

const PLOT_PX = 140;
const monthLabel = (key: string) => `T${Number(key.slice(5))}`;
const monthLong = (key: string) => `Tháng ${Number(key.slice(5))}/${key.slice(0, 4)}`;
const compact = (v: number) => (v >= 1_000_000 ? `${(v / 1_000_000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}tr` : v >= 1000 ? `${Math.round(v / 1000)}k` : String(v));

/**
 * One series of monthly amounts as columns: thin bars from one baseline, the highest month labeled,
 * every month on hover/focus. The months table below the chart (or the session list) is the full view.
 */
export default function EarningsChart({ months, field, title }: { months: MonthEarnings[]; field: 'earned' | 'fees'; title: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const values = months.map(m => m[field]);
  const max = Math.max(...values, 0);
  const peak = max > 0 ? values.indexOf(max) : -1;
  const shown = hover ?? null;

  return (
    <figure className="ui-panel p-4 sm:p-5">
      <figcaption className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-semibold text-zinc-800 dark:text-white">{title}</span>
        <span className="text-[11px] text-zinc-500">{months.length} tháng gần nhất</span>
      </figcaption>

      {max === 0 ? (
        <p className="py-10 text-center text-sm text-zinc-500">Chưa có buổi có phí nào hoàn thành trong {months.length} tháng gần nhất.</p>
      ) : (
        <div className="relative mt-4">
          {/* Tooltip for the hovered/focused month */}
          {shown !== null && (
            <div role="status" className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full rounded-lg border border-zinc-200 dark:border-white/10 bg-surface dark:bg-[#2b2924] px-2.5 py-1.5 shadow-lg whitespace-nowrap"
              style={{ left: `${((shown + 0.5) / months.length) * 100}%` }}>
              <p className="text-[11px] text-zinc-500">{monthLong(months[shown].month)}</p>
              <p className="text-sm font-semibold tabular-nums text-zinc-800 dark:text-white">{formatVnd(values[shown])}</p>
              <p className="text-[11px] text-zinc-500">{months[shown].sessions} buổi</p>
            </div>
          )}
          <div className="flex items-end border-b border-zinc-200 dark:border-white/10" style={{ height: PLOT_PX }}>
            {months.map((m, i) => {
              const h = values[i] > 0 ? Math.max(4, Math.round((values[i] / max) * (PLOT_PX - 20))) : 0;
              return (
                <button key={m.month} type="button" aria-label={`${monthLong(m.month)}: ${formatVnd(values[i])}, ${m.sessions} buổi`}
                  onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
                  className="group relative flex h-full flex-1 items-end justify-center outline-none">
                  {i === peak && hover === null && (
                    <span className="absolute text-[10px] font-semibold tabular-nums text-zinc-600 dark:text-slate-300" style={{ bottom: h + 4 }}>{compact(values[i])}</span>
                  )}
                  <span style={{ height: h }}
                    className={cn('w-full max-w-6 rounded-t-[4px] bg-[#a65136] dark:bg-[#cf7a52] transition-opacity',
                      hover !== null && hover !== i && 'opacity-40', 'group-focus-visible:ring-2 group-focus-visible:ring-primary/40')} />
                </button>
              );
            })}
          </div>
          <div className="flex">
            {months.map((m, i) => (
              <span key={m.month} className={cn('flex-1 pt-1.5 text-center text-[10px] tabular-nums', hover === i ? 'text-zinc-800 dark:text-white font-semibold' : 'text-zinc-500')}>{monthLabel(m.month)}</span>
            ))}
          </div>
        </div>
      )}
    </figure>
  );
}
