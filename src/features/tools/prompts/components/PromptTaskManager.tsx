'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, Check, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { createPromptTaskAction, deletePromptTaskAction, movePromptTaskAction, renamePromptTaskAction } from '../actions/tasks';

type Task = { id: string; slug: string; label: string; _count: { prompts: number } };

/** The kinds of work prompts are filed under: add, rename, reorder, delete. */
export default function PromptTaskManager({ tasks }: { tasks: Task[] }) {
  const router = useRouter();
  const [label, setLabel] = useState('');
  const [editing, setEditing] = useState<{ id: string; label: string } | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = (fn: () => Promise<{ success: boolean; error?: string }>, after?: () => void) => start(async () => {
    setError(null);
    const res = await fn();
    if (!res.success) { setError(res.error ?? 'Có lỗi xảy ra.'); return; }
    after?.();
    router.refresh();
  });

  const input = 'rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-sm text-zinc-800 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 dark:border-white/10 dark:bg-white/5 dark:text-white';
  const iconBtn = 'grid h-8 w-8 place-items-center rounded-lg text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-800 disabled:opacity-30 dark:hover:bg-white/10 dark:hover:text-white';

  return (
    <div className="space-y-5">
      <form onSubmit={e => { e.preventDefault(); run(() => createPromptTaskAction(label), () => setLabel('')); }} className="flex flex-wrap gap-2">
        <input value={label} onChange={e => setLabel(e.target.value)} maxLength={40} placeholder="Tên loại công việc mới, ví dụ: Dịch thuật"
          className={`${input} min-w-[16rem] flex-1`} />
        <button type="submit" disabled={pending || !label.trim()}
          className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-bold text-white transition hover:bg-brand/90 disabled:opacity-50">
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}Thêm
        </button>
      </form>

      {error && <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>}

      <ul className="ui-admin-card divide-y divide-zinc-200 dark:divide-white/10">
        {tasks.length === 0 && <li className="px-5 py-10 text-center text-sm text-zinc-500">Chưa có loại công việc nào.</li>}
        {tasks.map((t, i) => (
          <li key={t.id} className="flex items-center gap-3 px-4 py-3">
            {editing?.id === t.id ? (
              <form className="flex flex-1 items-center gap-2"
                onSubmit={e => { e.preventDefault(); run(() => renamePromptTaskAction(t.id, editing.label), () => setEditing(null)); }}>
                <input autoFocus value={editing.label} maxLength={40} onChange={e => setEditing({ id: t.id, label: e.target.value })} className={`${input} flex-1 py-1.5`} />
                <button type="submit" className={iconBtn} aria-label="Lưu"><Check className="h-4 w-4" /></button>
                <button type="button" onClick={() => setEditing(null)} className={iconBtn} aria-label="Thôi"><X className="h-4 w-4" /></button>
              </form>
            ) : (
              <>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-zinc-800 dark:text-slate-100">{t.label}</p>
                  <p className="text-xs text-zinc-500">{t._count.prompts} prompt · /tools/prompts?task={t.slug}</p>
                </div>
                <button type="button" disabled={pending || i === 0} onClick={() => run(() => movePromptTaskAction(t.id, -1))} className={iconBtn} aria-label="Lên"><ArrowUp className="h-4 w-4" /></button>
                <button type="button" disabled={pending || i === tasks.length - 1} onClick={() => run(() => movePromptTaskAction(t.id, 1))} className={iconBtn} aria-label="Xuống"><ArrowDown className="h-4 w-4" /></button>
                <button type="button" onClick={() => setEditing({ id: t.id, label: t.label })} className={iconBtn} aria-label="Đổi tên"><Pencil className="h-4 w-4" /></button>
                {confirm === t.id ? (
                  <span className="flex items-center gap-2 text-sm">
                    <button type="button" onClick={() => run(() => deletePromptTaskAction(t.id), () => setConfirm(null))} className="font-semibold text-rose-600 hover:underline">Xoá</button>
                    <button type="button" onClick={() => setConfirm(null)} className="text-zinc-500 hover:underline">Thôi</button>
                  </span>
                ) : (
                  <button type="button" onClick={() => setConfirm(t.id)} className={`${iconBtn} hover:!text-rose-600`} aria-label="Xoá"
                    title={t._count.prompts ? `${t._count.prompts} prompt sẽ không còn loại công việc` : undefined}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
