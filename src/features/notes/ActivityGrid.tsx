'use client';

/*
 * Nhịp ghi chép: the notebook's last weeks as a grid of days, darker the more was noted that day, and the days in a
 * row the member has written something. Days are Vietnam's (the server counts them so).
 */
import { useMemo } from 'react';

const WEEKS = 17;
const DAY = 86_400_000;
const LEVEL = ['bg-ink/[0.09]', 'bg-amber-200', 'bg-amber-300', 'bg-amber-400', 'bg-amber-500'];

export function ActivityGrid({ activity, streak, today }: { activity: Record<string, number>; streak: number; today: string }) {
  // Columns are weeks, Monday on top; the last column ends today. Days are counted on their dates alone.
  const weeks = useMemo(() => {
    const end = Date.parse(`${today}T00:00:00Z`);
    const monday = (new Date(end).getUTCDay() + 6) % 7;
    const start = end - (monday + (WEEKS - 1) * 7) * DAY;
    return Array.from({ length: WEEKS }, (_, w) => Array.from({ length: 7 }, (_, d) => {
      const t = start + (w * 7 + d) * DAY;
      if (t > end) return null;
      const day = new Date(t).toISOString().slice(0, 10);
      return { day, n: activity[day] ?? 0 };
    }));
  }, [activity, today]);
  const total = weeks.flat().reduce((s, c) => s + (c?.n ?? 0), 0);

  return (
    <div className="space-y-2 px-2">
      <div className="flex items-baseline justify-between">
        <p className="ui-admin-nav-heading !px-0">Nhịp ghi chép</p>
        {streak > 0 && <span className="note-hand text-[15px] text-ink" title={`${streak} ngày liền có ghi`}>🔥 {streak} ngày</span>}
      </div>
      <div className="flex gap-[3px]" role="img" aria-label={`${total} tờ note trong ${WEEKS} tuần qua${streak ? `, ${streak} ngày liền` : ''}`}>
        {weeks.map((col, w) => (
          <div key={w} className="flex flex-col gap-[3px]">
            {col.map((c, d) => c
              ? <span key={d} title={`${c.day.split('-').reverse().join('/')}: ${c.n} tờ`}
                  className={`h-[10px] w-[10px] rounded-[3px] ${LEVEL[c.n === 0 ? 0 : c.n < 2 ? 1 : c.n < 4 ? 2 : c.n < 7 ? 3 : 4]}`} />
              : <span key={d} className="h-[10px] w-[10px]" />)}
          </div>
        ))}
      </div>
      <p className="note-hand text-[14px] leading-tight text-muted">
        {total ? `${total} tờ trong ${WEEKS} tuần qua` : 'Chưa ghi gì mấy tuần nay, viết một dòng thôi cũng được 🌱'}
      </p>
    </div>
  );
}
