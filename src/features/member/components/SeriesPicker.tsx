'use client';

import React, { useEffect, useState, useTransition } from 'react';
import { Check, Layers, Loader2, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { createMySeriesAction, getMySeriesAction, type MySeries } from '@/features/member/actions/series';

/**
 * Pick one of the writer's own series for this article, or create a new one in place.
 * A newly added article goes last in its series.
 */
export default function SeriesPicker({ value, onChange }: { value: string | null; onChange: (id: string | null) => void }) {
  const [series, setSeries] = useState<MySeries[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    let alive = true;
    getMySeriesAction().then(rows => { if (alive) setSeries(rows); }).catch(() => { if (alive) setSeries([]); });
    return () => { alive = false; };
  }, []);

  const create = () => {
    startTransition(async () => {
      const res = await createMySeriesAction({ title });
      if (!res.success) { toast.error(res.error); return; }
      setSeries(prev => [res.series, ...(prev ?? [])]);
      onChange(res.series.id);
      setTitle('');
      setCreating(false);
      toast.success(`Đã tạo series “${res.series.title}”`);
    });
  };

  const selected = series?.find(s => s.id === value);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-[13px] font-medium text-zinc-700 dark:text-slate-200">
          <Layers className="w-3.5 h-3.5 text-zinc-400" /> Series <span className="font-normal text-zinc-400">· tuỳ chọn</span>
        </span>
        {!creating && (
          <button type="button" onClick={() => setCreating(true)} className="flex items-center gap-1 text-xs font-medium text-primary hover:underline">
            <Plus className="w-3.5 h-3.5" /> Tạo series mới
          </button>
        )}
      </div>

      {creating && (
        <form onSubmit={e => { e.preventDefault(); create(); }}
          className="flex items-center gap-2 p-2 pl-4 bg-white dark:bg-white/5 border border-primary/40 rounded-2xl ring-4 ring-primary/10">
          <input autoFocus value={title} onChange={e => setTitle(e.target.value)} maxLength={120}
            placeholder="Tên series, ví dụ: Học Next.js từ đầu"
            className="min-w-0 flex-1 bg-transparent text-sm font-medium outline-none" />
          <button type="submit" disabled={isPending || title.trim().length < 3}
            className="flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-semibold text-white disabled:opacity-40">
            {isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />} Tạo
          </button>
          <button type="button" onClick={() => { setCreating(false); setTitle(''); }} aria-label="Huỷ tạo series"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/10">
            <X className="w-4 h-4" />
          </button>
        </form>
      )}

      {series === null ? (
        <div className="h-[52px] rounded-2xl bg-zinc-100 dark:bg-white/5 animate-pulse" />
      ) : series.length === 0 && !creating ? (
        <button type="button" onClick={() => setCreating(true)}
          className="w-full rounded-2xl border border-dashed border-zinc-300 dark:border-white/10 px-4 py-4 text-left text-sm text-zinc-500 hover:border-primary/50 hover:text-primary transition-colors">
          Gom các bài liên quan thành một chuỗi để người đọc theo dõi theo thứ tự. <span className="font-semibold">Tạo series đầu tiên →</span>
        </button>
      ) : series.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => onChange(null)}
            className={`h-9 rounded-full px-4 text-xs font-semibold transition-colors ${value === null ? 'bg-zinc-800 text-white dark:bg-white dark:text-zinc-900' : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-white/5 dark:text-slate-300'}`}>
            Không thuộc series
          </button>
          {series.map(s => (
            <button key={s.id} type="button" onClick={() => onChange(s.id)} aria-pressed={value === s.id}
              className={`flex h-9 max-w-full items-center gap-2 rounded-full px-4 text-xs font-semibold transition-colors ${value === s.id ? 'bg-primary text-white' : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-white/5 dark:text-slate-200'}`}>
              <span className="truncate">{s.title}</span>
              <span className={`tabular-nums ${value === s.id ? 'text-white/70' : 'text-zinc-400'}`}>{s.articleCount}</span>
            </button>
          ))}
        </div>
      )}

      {selected && (
        <p className="text-xs text-zinc-500">
          Bài này nằm trong <span className="font-semibold text-zinc-700 dark:text-slate-200">{selected.title}</span>. Bài mới thêm vào sẽ đứng cuối series.
        </p>
      )}
    </div>
  );
}
