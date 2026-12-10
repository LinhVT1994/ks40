'use client';

/*
 * A note's deadline: a small badge saying how near it is (red once past, amber within two days), and the field to
 * set or clear it. Days are counted in Việt Nam's time, as the calendar boards are.
 */
import { useSyncExternalStore } from 'react';
import { AlarmClock, X } from 'lucide-react';
import { dueOf, todayIn } from './lib';

/** Today, read in the browser only (the server's day may differ), and again each minute. */
const subscribe = (on: () => void) => { const t = setInterval(on, 60_000); return () => clearInterval(t); };
export const useToday = () => useSyncExternalStore(subscribe, () => todayIn(), () => '');

const TONE = {
  late: 'bg-rose-600 text-white',
  soon: 'bg-amber-400 text-amber-950',
  later: 'bg-black/[0.08] text-current',
} as const;

export function DueBadge({ due, className = '' }: { due: string | null | undefined; className?: string }) {
  const today = useToday();
  const at = today ? dueOf(due, today) : null;
  if (!at) return null;
  const [y, m, d] = due!.split('-');
  return (
    <span title={`Hạn chót: ${Number(d)}/${Number(m)}/${y}`}
      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${TONE[at.tone]} ${className}`}>
      <AlarmClock size={12} strokeWidth={2.2} aria-hidden />{at.label}
    </span>
  );
}

/** The field for a deadline: a day, and a way to clear it. */
export function DueInput({ value, onChange, compact = false }: { value: string | null | undefined; onChange: (due: string | null) => void; compact?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border border-black/10 bg-white/70 pl-2.5 pr-1 dark:border-white/15 dark:bg-white/5 ${compact ? 'h-7 text-[12px]' : 'h-9 text-[13.5px]'}`}>
      <AlarmClock size={compact ? 13 : 15} className="shrink-0 opacity-60" aria-hidden />
      <input type="date" value={value ?? ''} onChange={e => onChange(e.target.value || null)} aria-label="Hạn chót"
        className="min-w-0 bg-transparent outline-none [color-scheme:light] dark:[color-scheme:dark]" />
      {value
        ? <button type="button" onClick={() => onChange(null)} aria-label="Bỏ hạn chót" title="Bỏ hạn chót" className="rounded-full p-1 opacity-50 hover:bg-black/10 hover:opacity-100"><X size={12} /></button>
        : <span className="w-1" />}
    </span>
  );
}
