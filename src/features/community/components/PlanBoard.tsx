'use client';

import { useMemo, useState, useTransition } from 'react';
import { CalendarDays, Check, ChevronDown, CircleDashed, ClipboardList, Loader2, MoreHorizontal, Plus, Timer, Trash2, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import Avatar from '@/components/shared/Avatar';
import type { FeedTaskStatus } from '@prisma/client';
import type { WsPerson, WsPlan, WsTask } from '../server/workspace';
import {
  createPlanAction, createTaskAction, deletePlanAction, deleteTaskAction, updatePlanAction, updateTaskAction,
} from '../actions/workspace';
import { AiBadge } from './FeedPostCard';
import FeedMarkdown from './FeedMarkdown';
import { CARD } from '../lib/ui';

/*
 * Tab "Kế hoạch" of a channel or group: plans, each with its tasks and how far along it is, and tasks outside any plan.
 * A task is ticked done in one click; its status (Cần làm, Đang làm, Xong), who holds it and its due date change in
 * place. Members' AIs add plans and tick tasks over MCP; theirs carry the "qua Claude" badge.
 */

const STATUS: Record<FeedTaskStatus, { label: string; icon: typeof Check; cls: string }> = {
  TODO: { label: 'Cần làm', icon: CircleDashed, cls: 'bg-zinc-500/10 text-zinc-600 dark:text-slate-300' },
  DOING: { label: 'Đang làm', icon: Timer, cls: 'bg-sky-500/12 text-sky-700 dark:text-sky-300' },
  DONE: { label: 'Xong', icon: Check, cls: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300' },
};
const NEXT: Record<FeedTaskStatus, FeedTaskStatus> = { TODO: 'DOING', DOING: 'DONE', DONE: 'TODO' };

const day = (iso: string) => new Date(iso).toLocaleDateString('vi-VN', { day: 'numeric', month: 'numeric' });
const dateInput = (iso: string | null) => (iso ? iso.slice(0, 10) : '');
/** Past its due date and not done. */
const late = (t: { dueAt: string | null; status: string }) => !!t.dueAt && t.status !== 'DONE' && new Date(t.dueAt).getTime() < new Date().setHours(0, 0, 0, 0);

function TaskRow({ t, people, canEdit, onChange, onDelete }: {
  t: WsTask; people: WsPerson[]; canEdit: boolean; onChange: (patch: Partial<WsTask> & { assigneeId?: string | null }) => void; onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(t.title);
  const S = STATUS[t.status];
  const done = t.status === 'DONE';
  return (
    <li className="group flex items-start gap-2.5 rounded-2xl px-2 py-2 transition hover:bg-ink/[0.03] dark:hover:bg-white/[0.04]">
      <button type="button" disabled={!canEdit} onClick={() => onChange({ status: done ? 'TODO' : 'DONE' })} aria-label={done ? 'Đánh dấu chưa xong' : 'Đánh dấu xong'}
        className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border-2 transition ${done
          ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-zinc-300 hover:border-emerald-500 dark:border-white/25'} disabled:cursor-default`}>
        {done && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
      </button>
      <div className="min-w-0 flex-1">
        {editing ? (
          <input autoFocus value={title} onChange={e => setTitle(e.target.value)} maxLength={160}
            onBlur={() => { setEditing(false); if (title.trim() && title !== t.title) onChange({ title: title.trim() }); else setTitle(t.title); }}
            onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setTitle(t.title); setEditing(false); } }}
            className="w-full rounded-lg bg-white px-2 py-0.5 text-[14.5px] text-ink outline-none ring-2 ring-primary/30 dark:bg-white/10" />
        ) : (
          <button type="button" disabled={!canEdit} onClick={() => setEditing(true)}
            className={`block w-full text-left text-[14.5px] leading-snug ${done ? 'text-muted line-through decoration-zinc-400/70' : 'text-ink'} disabled:cursor-default`}>
            {t.title}
          </button>
        )}
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[12px]">
          <button type="button" disabled={!canEdit} onClick={() => onChange({ status: NEXT[t.status] })} title="Đổi trạng thái"
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium transition ${S.cls} disabled:cursor-default`}>
            <S.icon className="h-3 w-3" />{S.label}
          </button>
          {/* Who holds it: a small picker over the avatar. */}
          <label className={`relative inline-flex items-center gap-1 rounded-full py-0.5 pl-0.5 pr-2 ring-1 ring-line/70 ${canEdit ? 'cursor-pointer hover:ring-primary/40' : ''}`}>
            {t.assignee ? <Avatar src={t.assignee.image} name={t.assignee.name} size={18} />
              : <span className="grid h-[18px] w-[18px] place-items-center rounded-full bg-ink/[0.06]"><UserRound className="h-3 w-3 text-muted" /></span>}
            <span className={t.assignee ? 'text-ink/80' : 'text-muted'}>{t.assignee?.name ?? 'Chưa giao'}</span>
            {canEdit && (
              <select value={t.assignee?.id ?? ''} onChange={e => onChange({ assigneeId: e.target.value || null })} aria-label="Giao cho"
                className="absolute inset-0 cursor-pointer opacity-0">
                <option value="">Chưa giao</option>
                {people.map(p => <option key={p.id} value={p.id}>{p.name ?? p.username ?? 'Thành viên'}</option>)}
              </select>
            )}
          </label>
          <label className={`relative inline-flex items-center gap-1 rounded-full px-2 py-0.5 ring-1 ${late(t) ? 'bg-rose-500/10 text-rose-600 ring-rose-300/60' : 'text-muted ring-line/70'} ${canEdit ? 'cursor-pointer hover:ring-primary/40' : ''}`}>
            <CalendarDays className="h-3 w-3" />{t.dueAt ? day(t.dueAt) : 'Hạn'}
            {canEdit && (
              <input type="date" value={dateInput(t.dueAt)} onChange={e => onChange({ dueAt: e.target.value || null })} aria-label="Hạn"
                className="absolute inset-0 cursor-pointer opacity-0" />
            )}
          </label>
          {t.viaAi && <AiBadge client={t.aiClient} />}
        </div>
      </div>
      {canEdit && (
        <button type="button" onClick={onDelete} aria-label="Xoá việc"
          className="mt-0.5 rounded-lg p-1 text-muted opacity-0 transition hover:bg-rose-500/10 hover:text-rose-600 group-hover:opacity-100 focus:opacity-100"><Trash2 className="h-3.5 w-3.5" /></button>
      )}
    </li>
  );
}

function AddTask({ onAdd }: { onAdd: (title: string) => Promise<boolean> }) {
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const add = async () => {
    if (!title.trim() || busy) return;
    setBusy(true);
    if (await onAdd(title.trim())) setTitle('');
    setBusy(false);
  };
  return (
    <div className="mt-1 flex items-center gap-2.5 px-2">
      <span className="grid h-5 w-5 shrink-0 place-items-center text-muted">{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-4 w-4" />}</span>
      <input value={title} onChange={e => setTitle(e.target.value)} maxLength={160} placeholder="Thêm việc, Enter để lưu"
        onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); void add(); } }}
        className="h-9 min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-muted sm:text-[14px]" />
    </div>
  );
}

export default function PlanBoard({ space, initialPlans, initialTasks, people, canEdit, meId }: {
  space: string; initialPlans: WsPlan[]; initialTasks: WsTask[]; people: WsPerson[]; canEdit: boolean; meId: string | null;
}) {
  const [plans, setPlans] = useState(initialPlans);
  const [loose, setLoose] = useState(initialTasks);
  const [mine, setMine] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState({ title: '', description: '', dueAt: '' });
  const [menu, setMenu] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const allTasks = useMemo(() => [...plans.flatMap(p => p.tasks), ...loose], [plans, loose]);
  const open = allTasks.filter(t => t.status !== 'DONE').length;
  const myOpen = meId ? allTasks.filter(t => t.status !== 'DONE' && t.assignee?.id === meId).length : 0;
  const visible = (t: WsTask) => (!mine || t.assignee?.id === meId) && (showDone || t.status !== 'DONE');

  /** Puts a changed task back where it lives. */
  const put = (t: WsTask) => {
    if (t.planId) setPlans(ps => ps.map(p => (p.id === t.planId ? { ...p, tasks: p.tasks.some(x => x.id === t.id) ? p.tasks.map(x => (x.id === t.id ? t : x)) : [...p.tasks, t] } : p)));
    else setLoose(ls => (ls.some(x => x.id === t.id) ? ls.map(x => (x.id === t.id ? t : x)) : [...ls, t]));
  };
  const drop = (t: WsTask) => {
    if (t.planId) setPlans(ps => ps.map(p => (p.id === t.planId ? { ...p, tasks: p.tasks.filter(x => x.id !== t.id) } : p)));
    else setLoose(ls => ls.filter(x => x.id !== t.id));
  };

  const change = (t: WsTask, patch: Partial<WsTask> & { assigneeId?: string | null }) => {
    // Shown at once; the server's copy replaces it, or the old one comes back.
    const assignee = patch.assigneeId === undefined ? t.assignee : people.find(p => p.id === patch.assigneeId) ?? null;
    put({ ...t, ...patch, assignee });
    start(async () => {
      const r = await updateTaskAction(t.id, { status: patch.status, title: patch.title, assigneeId: patch.assigneeId, dueAt: patch.dueAt });
      if (r.ok) put(r.task); else { put(t); toast.error(r.error); }
    });
  };

  const remove = (t: WsTask) => {
    drop(t);
    start(async () => {
      const r = await deleteTaskAction(t.id);
      if (!r.ok) { put(t); toast.error(r.error); }
    });
  };

  const add = async (title: string, planId: string | null) => {
    const r = await createTaskAction({ space, title, planId });
    if (!r.ok) { toast.error(r.error); return false; }
    put(r.task);
    return true;
  };

  const newPlan = () => start(async () => {
    const r = await createPlanAction({ space, title: draft.title, description: draft.description || undefined, dueAt: draft.dueAt || null });
    if (!r.ok) { toast.error(r.error); return; }
    setPlans(ps => [{ id: r.id, title: draft.title.trim(), description: draft.description.trim() || null, dueAt: draft.dueAt ? new Date(draft.dueAt).toISOString() : null, status: 'ACTIVE', viaAi: false, aiClient: null, createdBy: null, tasks: [] }, ...ps]);
    setDraft({ title: '', description: '', dueAt: '' });
    setCreating(false);
  });

  const setPlanStatus = (p: WsPlan, status: 'ACTIVE' | 'DONE') => {
    setMenu(null);
    setPlans(ps => ps.map(x => (x.id === p.id ? { ...x, status } : x)));
    start(async () => {
      const r = await updatePlanAction(p.id, { status });
      if (!r.ok) { setPlans(ps => ps.map(x => (x.id === p.id ? p : x))); toast.error(r.error); }
    });
  };

  const removePlan = (p: WsPlan) => {
    setMenu(null);
    if (!window.confirm(`Xoá kế hoạch "${p.title}" và ${p.tasks.length} việc trong đó?`)) return;
    setPlans(ps => ps.filter(x => x.id !== p.id));
    start(async () => {
      const r = await deletePlanAction(p.id);
      if (!r.ok) { setPlans(ps => [p, ...ps]); toast.error(r.error); }
    });
  };

  const taskList = (tasks: WsTask[], planId: string | null) => {
    const shown = tasks.filter(visible);
    const hiddenDone = !showDone ? tasks.filter(t => t.status === 'DONE' && (!mine || t.assignee?.id === meId)).length : 0;
    return (
      <>
        {shown.length > 0 && (
          <ul className="space-y-0.5">
            {shown.map(t => <TaskRow key={t.id} t={t} people={people} canEdit={canEdit} onChange={patch => change(t, patch)} onDelete={() => remove(t)} />)}
          </ul>
        )}
        {hiddenDone > 0 && (
          <button type="button" onClick={() => setShowDone(true)} className="ml-2 mt-1 text-[12.5px] font-medium text-muted hover:text-primary">+ {hiddenDone} việc đã xong</button>
        )}
        {canEdit && !mine && <AddTask onAdd={title => add(title, planId)} />}
      </>
    );
  };

  return (
    <div className="space-y-4">
      {/* The board's toolbar: what is shown, and a new plan. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="ui-segmented">
          {[{ on: !mine, label: `Tất cả · ${open}`, set: false }, ...(meId ? [{ on: mine, label: `Việc của tôi · ${myOpen}`, set: true }] : [])].map(b => (
            <button key={b.label} type="button" onClick={() => setMine(b.set)} aria-pressed={b.on}
              className={`rounded-full px-3.5 py-1.5 text-[13px] font-medium transition ${b.on ? 'bg-white text-ink shadow-sm dark:bg-white/15' : 'text-muted hover:text-ink'}`}>{b.label}</button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-muted">
            <input type="checkbox" checked={showDone} onChange={e => setShowDone(e.target.checked)} className="h-4 w-4 accent-[var(--color-primary)]" />Hiện việc đã xong
          </label>
          {canEdit && (
            <button type="button" onClick={() => setCreating(c => !c)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-[13.5px] font-semibold text-white shadow-[0_8px_20px_-10px] shadow-primary/80 transition hover:bg-primary/90">
              <Plus className="h-4 w-4" />Kế hoạch mới
            </button>
          )}
        </div>
      </div>

      {creating && (
        <form onSubmit={e => { e.preventDefault(); newPlan(); }} className={`${CARD} space-y-3 p-5`}>
          <input autoFocus value={draft.title} onChange={e => setDraft(d => ({ ...d, title: e.target.value }))} maxLength={160} placeholder="Tên kế hoạch, ví dụ: Chuẩn hoá template Revit Q1"
            className="w-full bg-transparent text-[18px] font-semibold text-ink outline-none placeholder:font-normal placeholder:text-muted" />
          <textarea value={draft.description} onChange={e => setDraft(d => ({ ...d, description: e.target.value }))} rows={2} maxLength={4000} placeholder="Mục tiêu, phạm vi (Markdown, không bắt buộc)"
            className="field-sizing-content block w-full resize-none bg-transparent text-[16px] text-ink outline-none placeholder:text-muted sm:text-[14.5px]" />
          <div className="flex flex-wrap items-center gap-2 border-t border-line/60 pt-3">
            <label className="inline-flex items-center gap-2 text-[13px] text-muted">
              <CalendarDays className="h-4 w-4" />Hạn
              <input type="date" value={draft.dueAt} onChange={e => setDraft(d => ({ ...d, dueAt: e.target.value }))} className="rounded-lg border border-line bg-white/80 px-2 py-1 text-ink dark:bg-white/5" />
            </label>
            <span className="ml-auto flex gap-2">
              <button type="button" onClick={() => setCreating(false)} className="ui-pill ui-pill-glass !h-9">Huỷ</button>
              <button type="submit" disabled={pending || !draft.title.trim()} className="ui-pill ui-pill-primary !h-9 inline-flex items-center gap-2 disabled:opacity-50">
                {pending && <Loader2 className="h-4 w-4 animate-spin" />}Tạo kế hoạch
              </button>
            </span>
          </div>
        </form>
      )}

      {plans.length === 0 && loose.length === 0 && !creating && (
        <div className="rounded-3xl border border-dashed border-line bg-white/40 px-6 py-14 text-center dark:bg-white/[0.02]">
          <ClipboardList className="mx-auto h-10 w-10 text-muted/60" />
          <p className="mt-3 font-semibold text-ink">Chưa có kế hoạch nào</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">
            {canEdit ? 'Tạo một kế hoạch rồi chia việc cho mọi người. Hoặc nhờ AI: "lập kế hoạch cho … trong nhóm này" (qua Lenote MCP).' : 'Thành viên của nhóm sẽ lập kế hoạch và chia việc ở đây.'}
          </p>
        </div>
      )}

      {plans.map(p => {
        const done = p.tasks.filter(t => t.status === 'DONE').length;
        const pct = p.tasks.length ? Math.round((done / p.tasks.length) * 100) : 0;
        const finished = p.status === 'DONE';
        if (mine && !p.tasks.some(visible)) return null;
        return (
          <section key={p.id} className={`${CARD} p-5 sm:p-6 ${finished ? 'opacity-75' : ''}`}>
            <header className="flex items-start gap-3">
              <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-2xl ${finished ? 'bg-emerald-500/12 text-emerald-600' : 'bg-primary/10 text-primary'}`}>
                {finished ? <Check className="h-5 w-5" /> : <ClipboardList className="h-5 w-5" />}
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="flex flex-wrap items-center gap-2 text-[17px] font-semibold leading-snug text-ink">
                  {p.title}
                  {finished && <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">Hoàn thành</span>}
                  {p.viaAi && <AiBadge client={p.aiClient} />}
                </h3>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-muted">
                  <span><b className="font-semibold tabular-nums text-ink/80">{done}/{p.tasks.length}</b> việc xong</span>
                  {p.dueAt && <span className={late({ dueAt: p.dueAt, status: p.status === 'DONE' ? 'DONE' : 'TODO' }) ? 'text-rose-600' : ''}><CalendarDays className="mr-1 inline h-3 w-3" />Hạn {day(p.dueAt)}</span>}
                  {p.createdBy?.name && <span>do {p.createdBy.name} lập</span>}
                </p>
              </div>
              {canEdit && (
                <div className="relative">
                  <button type="button" onClick={() => setMenu(m => (m === p.id ? null : p.id))} aria-label="Tuỳ chọn kế hoạch"
                    className="rounded-full p-1.5 text-muted transition hover:bg-ink/[0.05] hover:text-ink"><MoreHorizontal className="h-4 w-4" /></button>
                  {menu === p.id && (
                    <>
                      <button type="button" aria-hidden tabIndex={-1} className="fixed inset-0 z-10 cursor-default" onClick={() => setMenu(null)} />
                      <div className="absolute right-0 z-20 mt-1 w-52 overflow-hidden rounded-2xl border border-line bg-white py-1 text-sm shadow-xl dark:bg-zinc-900">
                        <button type="button" onClick={() => setPlanStatus(p, finished ? 'ACTIVE' : 'DONE')} className="flex w-full items-center gap-2 px-3.5 py-2 text-left hover:bg-ink/[0.04]">
                          <Check className="h-4 w-4" />{finished ? 'Mở lại kế hoạch' : 'Đánh dấu hoàn thành'}
                        </button>
                        <button type="button" onClick={() => removePlan(p)} className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10">
                          <Trash2 className="h-4 w-4" />Xoá kế hoạch
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </header>
            {p.tasks.length > 0 && (
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-ink/[0.06]">
                <div className="h-full rounded-full bg-gradient-to-r from-primary to-emerald-500 transition-[width] duration-500" style={{ width: `${pct}%` }} />
              </div>
            )}
            {p.description && (
              <details className="group mt-3">
                <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-[12.5px] font-medium text-muted hover:text-ink [&::-webkit-details-marker]:hidden">
                  Mục tiêu <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
                </summary>
                <div className="mt-2 rounded-2xl bg-ink/[0.03] px-4 py-3 text-[14px] dark:bg-white/[0.04]"><FeedMarkdown content={p.description} /></div>
              </details>
            )}
            <div className="mt-3">{taskList(p.tasks, p.id)}</div>
          </section>
        );
      })}

      {(loose.length > 0 || (canEdit && plans.length > 0 && !mine)) && (!mine || loose.some(visible)) && (
        <section className={`${CARD} p-5 sm:p-6`}>
          <h3 className="mb-2 text-[15px] font-semibold text-ink">Việc khác <span className="font-normal text-muted">· không thuộc kế hoạch nào</span></h3>
          {taskList(loose, null)}
        </section>
      )}
      {canEdit && plans.length === 0 && loose.length === 0 && !creating && (
        <section className={`${CARD} p-5 sm:p-6`}>
          <h3 className="mb-2 text-[15px] font-semibold text-ink">Việc lẻ</h3>
          {taskList([], null)}
        </section>
      )}
    </div>
  );
}
