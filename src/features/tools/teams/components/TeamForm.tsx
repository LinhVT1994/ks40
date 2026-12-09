'use client';

import { useCallback, useState, useTransition, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, ArrowDown, ArrowUp, Check, ChevronDown, Lightbulb, Loader2, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import type { ArticleStatus } from '@prisma/client';
import { readLayout, readLinks, TEAM_LIMITS as L, type TeamLayout, type TeamLink } from '../lib/limits';
import { botColor } from '../lib/colors';
import TeamGraph, { type GraphEdit } from './TeamGraph';
import { deleteTeamAction, rejectTeamAction, saveTeamAction, type TeamMemberData } from '../actions/manage';

/*
 * Building a team, for members (/tools/teams/new, /tools/teams/mine/[id]) and admins (/admin/teams). Numbered
 * sections like the prompt form; the bots are cards that can be added, removed and moved, with the relay previewed
 * beside the form. A member saves a draft or sends it for review; an admin picks the status, or turns it down.
 */

type Initial = {
  id: string; name: string; description: string; outcome: string | null; topicId: string | null; status: ArticleStatus; reviewNote: string | null;
  members: { name: string; role: string; prompt: string; handoff: string | null; posX: number | null; posY: number | null }[];
  layout?: unknown;
  links?: unknown;
  author?: { name: string | null } | null;
};

const STATUS_LABEL: Partial<Record<ArticleStatus, string>> = { DRAFT: 'Nháp', PENDING: 'Chờ duyệt', PUBLISHED: 'Đã đăng', REJECTED: 'Chưa duyệt' };

const FIELD = 'block w-full rounded-xl border border-zinc-300 bg-white px-4 py-3 text-[15px] text-zinc-800 outline-none transition placeholder:text-zinc-400 focus:border-primary focus:ring-2 focus:ring-primary/20 dark:border-white/10 dark:bg-white/5 dark:text-white';
const LABEL = 'mb-1.5 flex items-center justify-between gap-3 text-sm font-medium text-zinc-700 dark:text-slate-200';

const TIPS = [
  'Mỗi bot chỉ làm một việc, ví dụ: tìm ý, viết nháp, biên tập.',
  'Ghi rõ bot nhận gì từ bot trước và giao gì cho bot sau.',
  'Bot cuối nên kiểm tra lại toàn bộ trước khi giao cho người dùng.',
  'Chạy thử cả đội vài lần trong Claude hoặc ChatGPT trước khi gửi.',
];

const EMPTY: TeamMemberData = { name: '', role: '', prompt: '', handoff: '' };

function Section({ step, title, hint, aside, children }: { step: number; title: string; hint?: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-3xl border border-zinc-200/80 bg-white/80 p-5 shadow-sm sm:p-7 dark:border-white/10 dark:bg-white/[0.03]">
      <header className="mb-5 flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[13px] font-bold text-primary tabular-nums">{step}</span>
          <div className="min-w-0">
            <h2 className="text-[17px] font-semibold tracking-tight text-zinc-900 dark:text-white">{title}</h2>
            {hint && <p className="mt-0.5 text-sm text-zinc-500 dark:text-slate-400">{hint}</p>}
          </div>
        </div>
        {aside}
      </header>
      <div className="space-y-5">{children}</div>
    </section>
  );
}

export default function TeamForm({ initial, topics, admin = false, doneHref }: {
  initial?: Initial;
  topics: { id: string; label: string }[];
  admin?: boolean;
  /** Where to go after saving or deleting. */
  doneHref?: string;
}) {
  const router = useRouter();
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [outcome, setOutcome] = useState(initial?.outcome ?? '');
  const [topicId, setTopicId] = useState(initial?.topicId ?? '');
  const [members, setMembers] = useState<TeamMemberData[]>(
    initial?.members.map(m => ({ ...m, handoff: m.handoff ?? '' })) ?? [{ ...EMPTY }, { ...EMPTY }],
  );
  const [layout, setLayout] = useState<TeamLayout>(() => readLayout(initial?.layout));
  // Cross-talk: who may message whom. Kept while a reason is still being typed, so not cleaned until saved.
  const [links, setLinks] = useState<TeamLink[]>(() => readLinks(initial?.links, initial?.members.length ?? 0));
  const setLinkWhen = (from: number, to: number, when: string) => setLinks(ls => ls.map(l => (l.from === from && l.to === to ? { ...l, when } : l)));
  const unlink = (from: number, to: number) => setLinks(ls => ls.filter(l => !(l.from === from && l.to === to)));
  const [open, setOpen] = useState(initial ? -1 : 0);
  const [status, setStatus] = useState<ArticleStatus>(initial?.status ?? (admin ? 'PUBLISHED' : 'PENDING'));
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pending, start] = useTransition();
  const count = (n: number, max: number) => <span className={`text-xs font-normal tabular-nums ${n > max * 0.9 ? 'text-amber-600' : 'text-zinc-400'}`}>{n}/{max}</span>;

  const setMember = (i: number, patch: Partial<TeamMemberData>) => setMembers(ms => ms.map((m, j) => (j === i ? { ...m, ...patch } : m)));
  const add = () => { if (members.length >= L.maxMembers) return; setMembers(ms => [...ms, { ...EMPTY }]); setOpen(members.length); };
  const pick = useCallback((i: number) => {
    setOpen(i);
    requestAnimationFrame(() => document.getElementById(`bot-card-${i}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }, []);
  // Edits made on the graph.
  const graphEdit: GraphEdit = {
    onMove: (key, p) => (typeof key === 'number' ? setMember(key, { posX: p.x, posY: p.y }) : setLayout(l => ({ ...l, [key]: p }))),
    onLink: (from, to) => {
      if (links.length >= L.links) { toast.error(`Một đội có tối đa ${L.links} đường trao đổi.`); return; }
      setLinks(ls => [...ls, { from, to, when: '' }]);
      setOpen(from);
      toast.success(`Đã nối. Ghi khi nào thì ${members[from].name.trim() || `Bot ${from + 1}`} nhắn ${members[to].name.trim() || `Bot ${to + 1}`}.`);
    },
    onUnlink: unlink,
    onReset: () => { setLayout({}); setMembers(ms => ms.map(m => ({ ...m, posX: null, posY: null }))); },
  };
  const remove = (i: number) => {
    setMembers(ms => ms.filter((_, j) => j !== i));
    const shift = (k: number) => (k > i ? k - 1 : k);
    setLinks(ls => ls.filter(l => l.from !== i && l.to !== i).map(l => ({ ...l, from: shift(l.from), to: shift(l.to) })));
    setOpen(-1);
  };
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= members.length) return;
    setMembers(ms => { const next = [...ms]; [next[i], next[j]] = [next[j], next[i]]; return next; });
    // Links follow the bots they join.
    const swap = (k: number) => (k === i ? j : k === j ? i : k);
    setLinks(ls => ls.map(l => ({ ...l, from: swap(l.from), to: swap(l.to) })));
    setOpen(o => (o === i ? j : o === j ? i : o));
  };

  const memberDone = (m: TeamMemberData) => !!(m.name.trim() && m.role.trim() && m.prompt.trim().length >= 20);
  const checklist = [
    { label: 'Tên đội', done: !!name.trim() },
    { label: 'Mô tả ngắn', done: !!description.trim() },
    { label: `Ít nhất ${L.minMembers} bot đủ thông tin`, done: members.filter(memberDone).length >= L.minMembers },
  ];

  const save = (next: ArticleStatus) => start(async () => {
    setError(null);
    const res = await saveTeamAction({ name, description, outcome, topicId: topicId || null, members, layout, links, status: next }, initial?.id);
    if (!res.success) { setError(res.error); return; }
    if (!admin) toast.success(next === 'DRAFT' ? 'Đã lưu nháp.' : 'Cảm ơn bạn! Đội đã được gửi và đang chờ duyệt.');
    if (doneHref) router.push(doneHref);
    router.refresh();
  });

  const reject = () => start(async () => {
    if (!initial) return;
    setError(null);
    const res = await rejectTeamAction(initial.id, note);
    if (!res.success) { setError(res.error); return; }
    if (doneHref) router.push(doneHref);
    router.refresh();
  });

  const destroy = () => start(async () => {
    if (!initial) return;
    const res = await deleteTeamAction(initial.id);
    if (!res.success) { setError(res.error ?? 'Không xoá được.'); return; }
    if (doneHref) router.push(doneHref);
    router.refresh();
  });

  const btn = 'inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm transition disabled:opacity-60';
  const iconBtn = 'flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 disabled:opacity-30 disabled:hover:bg-transparent dark:hover:bg-white/10 dark:hover:text-white';

  return (
    <form onSubmit={e => { e.preventDefault(); save(admin ? status : 'PENDING'); }}
      className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-6">
        {initial?.status === 'REJECTED' && initial.reviewNote && (
          <div className="flex gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div><p className="font-semibold">Chưa được duyệt</p><p className="mt-0.5 whitespace-pre-line">{initial.reviewNote}</p></div>
          </div>
        )}
        {!admin && initial?.status === 'PUBLISHED' && (
          <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
            Đội này đang hiện trên Lenote. Sửa xong và gửi lại, đội sẽ tạm ẩn cho tới khi admin duyệt.
          </p>
        )}

        <Section step={1} title="Giới thiệu" hint="Người xem thấy phần này đầu tiên.">
          <label className="block">
            <span className={LABEL}>Tên đội {count(name.length, L.name)}</span>
            <input value={name} onChange={e => setName(e.target.value)} maxLength={L.name} required autoFocus={!initial}
              placeholder="Ví dụ: Đội viết bài blog chuẩn SEO" className={FIELD} />
          </label>
          <label className="block">
            <span className={LABEL}>Mô tả ngắn {count(description.length, L.description)}</span>
            <input value={description} onChange={e => setDescription(e.target.value)} maxLength={L.description} required
              placeholder="Đội này làm gì, cho ai" className={FIELD} />
          </label>
          <div className="grid gap-5 sm:grid-cols-2">
            <label className="block">
              <span className={LABEL}>Kết quả cuối cùng {count(outcome.length, L.outcome)}</span>
              <input value={outcome} onChange={e => setOutcome(e.target.value)} maxLength={L.outcome}
                placeholder="Ví dụ: một bài blog đã biên tập" className={FIELD} />
            </label>
            <label className="block">
              <span className={LABEL}>Lĩnh vực</span>
              <select value={topicId} onChange={e => setTopicId(e.target.value)} className={FIELD}>
                <option value="">Không chọn</option>
                {topics.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </label>
          </div>
        </Section>

        <Section step={2} title="Các bot trong đội" hint="Theo thứ tự làm việc: bot trên làm xong thì giao cho bot dưới."
          aside={<span className="shrink-0 text-xs text-zinc-400 tabular-nums">{members.length}/{L.maxMembers}</span>}>
          {/* The team drawn as it is being built: click a bot to edit it, "+" to add one. */}
          <TeamGraph at={open} outcome={outcome.trim() || null} onPick={pick} onAdd={members.length < L.maxMembers ? add : undefined} layout={layout} links={links} edit={graphEdit}
            members={members.map((m, i) => ({ ...m, name: m.name.trim() || `Bot ${i + 1}`, role: m.role.trim() || 'Chưa có vai trò', handoff: m.handoff?.trim() || null }))} />
          <ol className="space-y-3">
            {members.map((m, i) => {
              const c = botColor(i);
              const isOpen = open === i;
              return (
                <li key={i} id={`bot-card-${i}`} className="scroll-mt-28 rounded-2xl border border-zinc-200 bg-white dark:border-white/10 dark:bg-white/[0.02]">
                  <div className="flex items-center gap-3 p-3">
                    <button type="button" onClick={() => setOpen(isOpen ? -1 : i)} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-expanded={isOpen}>
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-semibold text-white ${c.bg}`}>{i + 1}</span>
                      <span className="min-w-0">
                        <span className={`block truncate text-[15px] font-semibold ${m.name.trim() ? 'text-zinc-900 dark:text-white' : 'text-zinc-400'}`}>{m.name.trim() || `Bot ${i + 1}`}</span>
                        <span className="block truncate text-xs text-zinc-500">{m.role.trim() || 'Chưa có vai trò'}</span>
                      </span>
                      {memberDone(m) ? <Check className="ml-auto h-4 w-4 shrink-0 text-emerald-500" /> : <span className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />}
                      <ChevronDown className={`h-4 w-4 shrink-0 text-zinc-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                    </button>
                    <span className="flex shrink-0 items-center">
                      <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className={iconBtn} aria-label="Đưa lên"><ArrowUp className="h-4 w-4" /></button>
                      <button type="button" onClick={() => move(i, 1)} disabled={i === members.length - 1} className={iconBtn} aria-label="Đưa xuống"><ArrowDown className="h-4 w-4" /></button>
                      <button type="button" onClick={() => remove(i)} disabled={members.length <= L.minMembers} className={`${iconBtn} hover:!text-rose-600`} aria-label="Bỏ bot này"><X className="h-4 w-4" /></button>
                    </span>
                  </div>
                  {isOpen && (
                    <div className="space-y-4 border-t border-zinc-100 p-4 dark:border-white/5">
                      <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                        <label className="block">
                          <span className={LABEL}>Tên bot {count(m.name.length, L.memberName)}</span>
                          <input value={m.name} onChange={e => setMember(i, { name: e.target.value })} maxLength={L.memberName} placeholder="Ví dụ: Người lên dàn ý" className={FIELD} />
                        </label>
                        <label className="block">
                          <span className={LABEL}>Vai trò {count(m.role.length, L.memberRole)}</span>
                          <input value={m.role} onChange={e => setMember(i, { role: e.target.value })} maxLength={L.memberRole} placeholder="Một dòng: bot này làm gì" className={FIELD} />
                        </label>
                      </div>
                      <label className="block">
                        <span className={LABEL}>Hướng dẫn cho bot {count(m.prompt.length, L.memberPrompt)}</span>
                        <textarea value={m.prompt} onChange={e => setMember(i, { prompt: e.target.value })} maxLength={L.memberPrompt} rows={8}
                          placeholder={i === 0 ? 'Bạn là... Nhận chủ đề từ người dùng, hãy...' : 'Bạn là... Nhận kết quả của bot trước, hãy...'}
                          className={`${FIELD} min-h-[180px] resize-y font-mono !text-[13.5px] leading-relaxed`} />
                      </label>
                      <label className="block">
                        <span className={LABEL}>{i < members.length - 1 ? `Giao gì cho “${members[i + 1].name.trim() || `Bot ${i + 2}`}”` : 'Giao gì cho người dùng'} {count((m.handoff ?? '').length, L.memberHandoff)}</span>
                        <input value={m.handoff ?? ''} onChange={e => setMember(i, { handoff: e.target.value })} maxLength={L.memberHandoff}
                          placeholder={i < members.length - 1 ? 'Ví dụ: dàn ý 5 phần kèm ý chính' : 'Ví dụ: bài viết hoàn chỉnh'} className={FIELD} />
                      </label>
                      <div className="rounded-2xl border border-dashed border-amber-300/70 bg-amber-50/50 p-4 dark:border-amber-400/25 dark:bg-amber-500/[0.04]">
                        <p className="text-sm font-medium text-zinc-800 dark:text-slate-100">⇄ Trao đổi với bot khác <span className="font-normal text-zinc-400">(không bắt buộc)</span></p>
                        <p className="mt-0.5 text-xs text-zinc-500">Ngoài việc chuyền cho bot sau, bot này được nhắn bất kỳ bot nào trong đội: hỏi thêm, nhờ kiểm tra, trả việc để sửa. Mỗi cặp tối đa {L.rounds} lượt.</p>
                        <ul className="mt-3 space-y-2">
                          {links.map((l, k) => l.from !== i ? null : (
                            <li key={k} className="grid gap-2 sm:grid-cols-[minmax(0,190px)_minmax(0,1fr)_auto]">
                              <select value={l.to} aria-label="Nhắn bot"
                                onChange={e => { const to = Number(e.target.value); if (!links.some(o => o.from === i && o.to === to)) setLinks(ls => ls.map(o => (o === l ? { ...o, to } : o))); }}
                                className={FIELD}>
                                {members.map((t, x) => x === i ? null : <option key={x} value={x}>@ {x + 1}. {t.name.trim() || `Bot ${x + 1}`}</option>)}
                              </select>
                              <input value={l.when} onChange={e => setLinkWhen(l.from, l.to, e.target.value)} maxLength={L.linkWhen} required aria-label="Khi nào nhắn"
                                placeholder="Khi nào? Ví dụ: bài lệch dàn ý hoặc thiếu ý" className={FIELD} />
                              <button type="button" onClick={() => unlink(l.from, l.to)} aria-label="Bỏ đường trao đổi" className={iconBtn + ' self-center'}><X className="h-4 w-4" /></button>
                            </li>
                          ))}
                        </ul>
                        {members.length > 1 && links.length < L.links && members.some((_, x) => x !== i && !links.some(o => o.from === i && o.to === x)) && (
                          <button type="button" className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-amber-700 hover:text-amber-800 dark:text-amber-300"
                            onClick={() => { const to = members.findIndex((_, x) => x !== i && !links.some(o => o.from === i && o.to === x)); setLinks(ls => [...ls, { from: i, to, when: '' }]); }}>
                            <Plus className="h-4 w-4" />Thêm trao đổi
                          </button>
                        )}
                        {links.filter(l => l.to === i).length > 0 && (
                          <p className="mt-2 text-xs text-zinc-500">Được nhắn bởi: {links.filter(l => l.to === i).map(l => members[l.from]?.name.trim() || `Bot ${l.from + 1}`).join(', ')}</p>
                        )}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
          <button type="button" onClick={add} disabled={members.length >= L.maxMembers}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-zinc-300 py-3 text-sm font-medium text-zinc-600 transition hover:border-primary hover:text-primary disabled:opacity-50 dark:border-white/15 dark:text-slate-300">
            <Plus className="h-4 w-4" />Thêm bot
          </button>
        </Section>

        {admin && (
          <Section step={3} title="Trạng thái">
            <select value={status} onChange={e => setStatus(e.target.value as ArticleStatus)} className={FIELD} aria-label="Trạng thái">
              {(['PUBLISHED', 'PENDING', 'DRAFT'] as ArticleStatus[]).map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
              {initial?.status === 'REJECTED' && <option value="REJECTED">{STATUS_LABEL.REJECTED}</option>}
            </select>
          </Section>
        )}

        {error && <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>}

        <div className="sticky bottom-3 z-10 flex flex-row-reverse flex-wrap items-center gap-2 rounded-2xl border border-zinc-200/80 bg-white/90 p-3 shadow-lg shadow-zinc-900/5 backdrop-blur dark:border-white/10 dark:bg-slate-900/90">
          {admin ? (
            <button type="submit" disabled={pending} className={`${btn} bg-brand font-bold text-white hover:bg-brand/90`}>
              {pending && <Loader2 className="h-4 w-4 animate-spin" />}Lưu
            </button>
          ) : (
            <>
              <button type="submit" disabled={pending} className={`${btn} bg-brand font-bold text-white hover:bg-brand/90`}>
                {pending && <Loader2 className="h-4 w-4 animate-spin" />}Gửi duyệt
              </button>
              <button type="button" disabled={pending} onClick={() => save('DRAFT')}
                className={`${btn} border border-zinc-300 font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5`}>
                Lưu nháp
              </button>
            </>
          )}
          {initial && (
            confirmDelete ? (
              <span className="mr-auto flex items-center gap-2 px-2 text-sm">
                Xoá đội này?
                <button type="button" onClick={destroy} disabled={pending} className="font-semibold text-rose-600 hover:underline">Xoá</button>
                <button type="button" onClick={() => setConfirmDelete(false)} className="text-zinc-500 hover:underline">Thôi</button>
              </span>
            ) : (
              <button type="button" onClick={() => setConfirmDelete(true)} className="mr-auto inline-flex items-center gap-1.5 px-2 text-sm text-zinc-500 hover:text-rose-600">
                <Trash2 className="h-4 w-4" />Xoá
              </button>
            )
          )}
          {!initial && !admin && <p className="mr-auto hidden px-2 text-xs text-zinc-500 sm:block">Admin duyệt rồi đăng lên Lenote, kèm tên bạn.</p>}
        </div>

        {admin && initial && initial.status !== 'REJECTED' && (
          <div className="space-y-3 rounded-3xl border border-rose-200/70 p-5 sm:p-7 dark:border-rose-500/20">
            <p className="text-sm font-semibold text-zinc-800 dark:text-white">Từ chối{initial.author?.name ? ` đội của ${initial.author.name}` : ''}</p>
            <textarea value={note} onChange={e => setNote(e.target.value)} rows={3} maxLength={500}
              placeholder="Lý do và gợi ý sửa, người tạo sẽ thấy ghi chú này" className={FIELD} />
            <button type="button" onClick={reject} disabled={pending || !note.trim()}
              className="rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-rose-700 disabled:opacity-50">
              Từ chối và báo cho người tạo
            </button>
          </div>
        )}
      </div>

      {/* The relay previewed, a checklist and tips, beside the form on wide screens. */}
      <aside className="hidden lg:block">
        <div className="sticky top-24 space-y-5">
          <ul className="space-y-1.5 rounded-2xl border border-zinc-200/80 p-4 text-sm dark:border-white/10">
            {checklist.map(c => (
              <li key={c.label} className={`flex items-center gap-2 ${c.done ? 'text-zinc-700 dark:text-slate-200' : 'text-zinc-400'}`}>
                <span className={`flex h-4 w-4 items-center justify-center rounded-full ${c.done ? 'bg-emerald-500 text-white' : 'border border-zinc-300 dark:border-white/20'}`}>
                  {c.done && <Check className="h-3 w-3" strokeWidth={3} />}
                </span>
                {c.label}
              </li>
            ))}
          </ul>

          {!admin && (
            <div className="rounded-2xl bg-amber-50/70 p-4 dark:bg-amber-500/[0.07]">
              <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-amber-900 dark:text-amber-200"><Lightbulb className="h-4 w-4" />Mẹo dựng đội tốt</p>
              <ul className="list-disc space-y-1.5 pl-4 text-[13px] leading-snug text-amber-900/80 dark:text-amber-100/70">
                {TIPS.map(t => <li key={t}>{t}</li>)}
              </ul>
            </div>
          )}
        </div>
      </aside>
    </form>
  );
}
