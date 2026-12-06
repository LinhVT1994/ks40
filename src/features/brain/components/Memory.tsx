'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { toast } from 'sonner';
import { AlertTriangle, Bot, CheckCheck, ChevronDown, Clock, GitFork, Globe2, History, Link2, MessagesSquare, Pencil, Pin, PinOff, Plus, Replace, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { deleteMemoryAction, markMemoryReviewedAction, overrideMemoryAction, replaceMemoryAction, saveMemoryAction, similarMemoriesAction, updateMemoryAction } from '../actions';
import ConfirmButton from './ConfirmButton';
import { fmtAgo, fmtDateTime } from './format';
import { kindLabel, MEMORY_KINDS } from '../lib/ui';

/*
 * Memories on the Brain pages: a composer to write one, and a card per memory (pin, edit, delete).
 * Content is Markdown, rendered without raw HTML (react-markdown escapes it).
 */

export type MemoryCardData = {
  id: string; title: string; content: string; kind: string; tags: string[]; pinned: boolean; source: string | null;
  key: string | null; project: { id: string; name: string } | null; session: string | null; updatedAt: Date | string;
  /** How many links it has to other memories. */
  links?: number;
  /** Written by a tool and not looked over since its last change. */
  unreviewed?: boolean;
  /** Neither changed nor looked over for a long time. */
  stale?: boolean;
  /** The memory that replaces this one. */
  supersededBy?: { id: string; title: string } | null;
  /** A project memory standing in, in its project, for this shared one (same key). */
  overrides?: { id: string; title: string } | null;
  /** For a shared memory: the projects that have their own version of it. */
  overriddenIn?: { id: string; project: { id: string; name: string } }[];
};
type ProjectOption = { id: string; name: string };
/** Where Brain pages live: "" on brain.lenote.dev, "/brain" on the main host (a string: this crosses to the client). */
type Links = { prefix: string };
const hrefs = (prefix: string) => ({
  memory: `${prefix}/memory`,
  detail: (id: string) => `${prefix}/memory/${id}`,
  project: (id: string) => `${prefix}/${id}`,
  session: (projectId: string, key: string) => `${prefix}/${projectId}/sessions/${encodeURIComponent(key)}`,
});


type Draft = { title: string; content: string; kind: string; tags: string; project: string; pinned: boolean };

type Similar = { id: string; title: string; kind: string; project: string | null; score: number };

function MemoryForm({ initial, projects, submit, onCancel, label, prefix, checkDuplicates = false, hideProject = false, projectRequired = false, done }: {
  initial: Draft; projects: ProjectOption[]; label: string; prefix?: string;
  submit: (d: Draft) => Promise<{ success: true; id?: string } | { success: false; error: string }>; onCancel?: () => void;
  /** Warn, while the title is typed, about memories that look like the same topic. */
  checkDuplicates?: boolean;
  hideProject?: boolean;
  /** A project must be chosen (no "shared" choice, no pin: a project's version of a shared memory). */
  projectRequired?: boolean;
  /** After saving (instead of refreshing the list). */
  done?: (r: { id?: string }) => void;
}) {
  const [d, setD] = useState(initial);
  const [pending, start] = useTransition();
  const [similar, setSimilar] = useState<Similar[]>([]);
  const router = useRouter();
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD(x => ({ ...x, [k]: v }));

  // Look for near copies a moment after typing stops.
  useEffect(() => {
    if (!checkDuplicates) return;
    let live = true;
    const t = setTimeout(async () => {
      const found = d.title.trim().length >= 3 ? await similarMemoriesAction(d.title, d.project) : [];
      if (live) setSimilar(found);
    }, 450);
    return () => { live = false; clearTimeout(t); };
  }, [checkDuplicates, d.title, d.project]);
  const field = 'w-full rounded-xl border border-line bg-white/80 px-3 text-sm outline-none transition focus:border-primary/50 focus:ring-4 focus:ring-primary/10 dark:bg-white/5';

  return (
    <form className="space-y-3"
      onSubmit={e => {
        e.preventDefault();
        start(async () => {
          const r = await submit(d);
          if (!r.success) { toast.error(r.error); return; }
          toast.success('Đã lưu memory');
          if (done) { done(r); return; }
          router.refresh();
          onCancel?.();
          if (!onCancel) setD({ ...initial, project: d.project });
        });
      }}>
      <input value={d.title} onChange={e => set('title', e.target.value)} placeholder="Tiêu đề, ví dụ: Quy ước đặt tên dầm" maxLength={200} required
        className={cn(field, 'h-10 font-medium')} aria-label="Tiêu đề" />
      {similar.length > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] px-3 py-2.5 text-[13px] text-amber-900 dark:text-amber-200">
          <p className="flex items-center gap-1.5 font-medium"><AlertTriangle className="h-3.5 w-3.5" /> Có vẻ đã có memory về chủ đề này. Sửa hoặc “thay bằng bản mới” mục đó sẽ gọn hơn thêm một mục nữa:</p>
          <ul className="mt-1.5 space-y-0.5">
            {similar.map(m => (
              <li key={m.id} className="flex items-center gap-2">
                <a href={`${prefix ?? ''}/memory/${m.id}`} target="_blank" rel="noopener" className="min-w-0 truncate font-medium underline decoration-amber-500/40 underline-offset-2 hover:decoration-amber-600">{m.title}</a>
                <span className="shrink-0 text-[11px] opacity-70">{kindLabel(m.kind)} · {m.project ?? 'Dùng chung'}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <textarea value={d.content} onChange={e => set('content', e.target.value)} rows={5} maxLength={8000} required
        placeholder={'Nội dung (Markdown). Viết như dặn một đồng nghiệp:\n- Dầm đặt tên D{rộng}x{cao}, ví dụ D300x700\n- Không dùng tiếng Việt có dấu trong tên family'}
        className={cn(field, 'resize-y py-2.5 font-mono text-[13px] leading-relaxed')} aria-label="Nội dung" />
      <div className={cn('grid gap-2', hideProject ? 'sm:grid-cols-[10rem_minmax(0,1fr)]' : 'sm:grid-cols-[10rem_minmax(0,1fr)_minmax(0,1fr)]')}>
        <select value={d.kind} onChange={e => set('kind', e.target.value)} className={cn(field, 'h-9')} aria-label="Loại">
          {[...new Set([...MEMORY_KINDS, d.kind])].map(k => <option key={k} value={k}>{kindLabel(k)}</option>)}
        </select>
        {!hideProject && (
          <select value={d.project} onChange={e => set('project', e.target.value)} required={projectRequired} className={cn(field, 'h-9')} aria-label="Thuộc dự án">
            {projectRequired ? <option value="" disabled>Chọn dự án…</option> : <option value="">Dùng chung cho mọi dự án</option>}
            {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
        <input value={d.tags} onChange={e => set('tags', e.target.value)} placeholder="Thẻ, cách nhau bằng dấu phẩy" className={cn(field, 'h-9')} aria-label="Thẻ" />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {!hideProject && !projectRequired && (
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-zinc-600 dark:text-slate-300">
            <input type="checkbox" checked={d.pinned} onChange={e => set('pinned', e.target.checked)} className="h-4 w-4 accent-[var(--color-primary)]" />
            Ghim lên đầu (AI luôn đọc trước)
          </label>
        )}
        <div className="ml-auto flex gap-2">
          {onCancel && <button type="button" onClick={onCancel} className="ui-pill ui-pill-glass h-9 px-4 text-sm">Huỷ</button>}
          <button type="submit" disabled={pending} className="ui-pill ui-pill-primary h-9 px-5 text-sm disabled:opacity-60">{pending ? 'Đang lưu…' : label}</button>
        </div>
      </div>
    </form>
  );
}

/** "Add a memory": a single line until opened. `project` presets the project (on a project's page). */
export function MemoryComposer({ projects, project = '', prefix = '' }: { projects: ProjectOption[]; project?: string; prefix?: string }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)}
        className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-line px-4 py-3.5 text-left text-sm text-zinc-500 transition hover:border-primary/40 hover:bg-white/50 hover:text-zinc-800 dark:hover:bg-white/5 dark:hover:text-white">
        <span className="grid h-7 w-7 place-items-center rounded-lg bg-primary/10 text-primary"><Plus className="h-4 w-4" /></span>
        Thêm điều cần nhớ: quyết định, quy ước, sở thích…
      </button>
    );
  }
  return (
    <div className="ui-panel p-4">
      <MemoryForm label="Lưu memory" projects={projects} onCancel={() => setOpen(false)} checkDuplicates prefix={prefix}
        initial={{ title: '', content: '', kind: 'note', tags: '', project, pinned: false }}
        submit={d => saveMemoryAction(d)} />
    </div>
  );
}

export function MemoryCard({ m, projects, links: { prefix }, showProject = true }: { m: MemoryCardData; projects: ProjectOption[]; links: Links; showProject?: boolean }) {
  const links = hrefs(prefix);
  const [editing, setEditing] = useState<false | 'edit' | 'replace' | 'override'>(false);
  const [expanded, setExpanded] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  const long = m.content.length > 420 || m.content.split('\n').length > 8;

  if (editing) {
    const initial = { title: m.title, content: m.content, kind: m.kind, tags: m.tags.join(', '), project: m.project?.id ?? '', pinned: m.pinned };
    return (
      <li className="ui-panel p-4">
        {editing === 'replace' ? (
          <>
            <p className="mb-3 flex items-start gap-2 rounded-xl bg-primary/[0.06] px-3 py-2 text-[13px] text-zinc-600 dark:text-slate-300">
              <Replace className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
              <span>Bản mới thay cho “{m.title}”: giữ dự án, key, ghim và vị trí trong cây quyết định. Bản cũ vẫn lưu làm lịch sử, AI sẽ không dùng nó nữa.</span>
            </p>
            <MemoryForm label="Lưu bản mới" projects={projects} onCancel={() => setEditing(false)} hideProject initial={initial}
              submit={d => replaceMemoryAction(m.id, d)} done={r => { if (r.id) router.push(links.detail(r.id)); }} />
          </>
        ) : editing === 'override' ? (
          <>
            <p className="mb-3 flex items-start gap-2 rounded-xl bg-primary/[0.06] px-3 py-2 text-[13px] text-zinc-600 dark:text-slate-300">
              <GitFork className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
              <span>Bản riêng của “{m.title}” cho một dự án: trong dự án đó, danh sách và AI dùng bản này thay cho luật chung. Các dự án khác vẫn dùng luật chung.</span>
            </p>
            <MemoryForm label="Lưu bản riêng" projects={projects} onCancel={() => setEditing(false)} projectRequired initial={{ ...initial, project: '' }}
              submit={d => overrideMemoryAction(m.id, d)} done={r => { if (r.id) router.push(links.detail(r.id)); }} />
          </>
        ) : (
          <MemoryForm label="Lưu thay đổi" projects={projects} onCancel={() => setEditing(false)} initial={initial}
            submit={d => updateMemoryAction(m.id, d)} />
        )}
      </li>
    );
  }

  const reviewed = () => start(async () => {
    const r = await markMemoryReviewedAction(m.id);
    if (!r.success) toast.error(r.error); else { toast.success('Đã đánh dấu đã xem'); router.refresh(); }
  });

  const togglePin = () => start(async () => {
    const r = await updateMemoryAction(m.id, { pinned: !m.pinned });
    if (!r.success) toast.error(r.error); else router.refresh();
  });
  const iconBtn = 'grid h-8 w-8 place-items-center rounded-lg text-zinc-400 transition hover:bg-zinc-500/10 hover:text-zinc-800 dark:hover:text-white';

  return (
    <li className={cn('group ui-panel relative px-5 py-4', m.pinned && !m.supersededBy && 'ring-1 ring-primary/25', m.supersededBy && 'opacity-75')}>
      {m.supersededBy && (
        <Link href={links.detail(m.supersededBy.id)} className="mb-2.5 flex items-center gap-2 rounded-lg bg-zinc-500/10 px-2.5 py-1.5 text-xs text-zinc-600 hover:text-primary dark:text-slate-300">
          <History className="h-3.5 w-3.5 shrink-0" /> <span className="min-w-0 truncate">Đã bị thay bởi <strong className="font-semibold">{m.supersededBy.title}</strong></span>
        </Link>
      )}
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
            <span className="rounded-md bg-zinc-500/10 px-1.5 py-0.5 font-semibold uppercase tracking-wide text-zinc-600 dark:text-slate-300">{kindLabel(m.kind)}</span>
            {m.pinned && <span className="inline-flex items-center gap-1 font-medium text-primary"><Pin className="h-3 w-3" /> Đã ghim</span>}
            {m.unreviewed && (
              <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/10 px-1.5 py-0.5 font-medium text-amber-700 dark:text-amber-300" title={`Do ${m.source} ghi, bạn chưa xem lại`}>
                <Bot className="h-3 w-3" /> AI ghi · chưa duyệt
              </span>
            )}
            {m.stale && !m.unreviewed && !m.supersededBy && (
              <span className="inline-flex items-center gap-1 rounded-md bg-zinc-500/10 px-1.5 py-0.5 font-medium" title="Lâu rồi không ai sửa hay xem lại: còn đúng không?">
                <Clock className="h-3 w-3" /> Lâu chưa xem
              </span>
            )}
            {m.overrides && (
              <Link href={links.detail(m.overrides.id)} className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-1.5 py-0.5 font-medium text-primary hover:bg-primary/15"
                title={`Trong dự án này, dùng thay cho luật chung “${m.overrides.title}”`}>
                <GitFork className="h-3 w-3" /> Thay luật chung
              </Link>
            )}
            {!!m.overriddenIn?.length && (
              <span className="inline-flex items-center gap-1 rounded-md bg-zinc-500/10 px-1.5 py-0.5 font-medium"
                title={`Có bản riêng ở: ${m.overriddenIn.map(o => o.project.name).join(', ')}`}>
                <GitFork className="h-3 w-3" /> Có bản riêng ở {m.overriddenIn.length} dự án
              </span>
            )}
            {showProject && (m.project
              ? <Link href={links.project(m.project.id)} className="truncate hover:text-primary">{m.project.name}</Link>
              : <span className="inline-flex items-center gap-1"><Globe2 className="h-3 w-3" /> Dùng chung</span>)}
            {m.session && m.project && (
              <Link href={links.session(m.project.id, m.session)} className="inline-flex items-center gap-1 font-mono hover:text-primary"><MessagesSquare className="h-3 w-3" />{m.session}</Link>
            )}
          </div>
          <h3 className="mt-1.5 text-[15px] font-semibold text-zinc-900 dark:text-white">
            <Link href={links.detail(m.id)} className="hover:text-primary">{m.title}</Link>
          </h3>
        </div>
        <div className="flex shrink-0 gap-0.5 opacity-60 transition group-hover:opacity-100 group-focus-within:opacity-100">
          {(m.unreviewed || (m.stale && !m.supersededBy)) && (
            <button type="button" onClick={reviewed} disabled={pending} title="Đã xem, nội dung đúng"
              className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-amber-700 transition hover:bg-amber-500/10 dark:text-amber-300">
              <CheckCheck className="h-4 w-4" /> Đã xem
            </button>
          )}
          <button type="button" onClick={togglePin} disabled={pending} className={iconBtn} title={m.pinned ? 'Bỏ ghim' : 'Ghim'} aria-label={m.pinned ? 'Bỏ ghim' : 'Ghim'}>
            {m.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
          </button>
          <button type="button" onClick={() => setEditing('edit')} className={iconBtn} title="Sửa" aria-label="Sửa"><Pencil className="h-4 w-4" /></button>
          {!m.supersededBy && (
            <button type="button" onClick={() => setEditing('replace')} className={iconBtn} title="Thay bằng bản mới (giữ bản cũ làm lịch sử)" aria-label="Thay bằng bản mới"><Replace className="h-4 w-4" /></button>
          )}
          {!m.project && !m.supersededBy && projects.length > 0 && (
            <button type="button" onClick={() => setEditing('override')} className={iconBtn} title="Bản riêng cho một dự án (dự án đó dùng bản này thay luật chung)" aria-label="Bản riêng cho một dự án"><GitFork className="h-4 w-4" /></button>
          )}
          <ConfirmButton title="Xoá" confirmText={`Xoá memory “${m.title}”?`} done="Đã xoá memory" action={deleteMemoryAction.bind(null, m.id)}
            className={cn(iconBtn, 'hover:text-rose-600 dark:hover:text-rose-400')}>
            <Trash2 className="h-4 w-4" />
          </ConfirmButton>
        </div>
      </div>

      <div className={cn('relative mt-2', long && !expanded && 'max-h-44 overflow-hidden')}>
        <div className="prose prose-sm prose-zinc max-w-none text-[13.5px] dark:prose-invert prose-p:my-1.5 prose-ul:my-1.5 prose-li:my-0.5 prose-pre:my-2 prose-headings:mb-1.5 prose-headings:mt-3 prose-code:before:content-none prose-code:after:content-none">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
        </div>
        {long && !expanded && <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[var(--glass-fill-strong)] to-transparent" />}
      </div>
      {long && (
        <button type="button" onClick={() => setExpanded(v => !v)} className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary">
          {expanded ? 'Thu gọn' : 'Xem hết'} <ChevronDown className={cn('h-3.5 w-3.5 transition', expanded && 'rotate-180')} />
        </button>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500">
        {m.tags.map(t => (
          <Link key={t} href={`${links.memory}?tag=${encodeURIComponent(t)}`} className="rounded-full border border-line px-2 py-0.5 hover:border-primary/40 hover:text-primary">#{t}</Link>
        ))}
        <span className="ml-auto flex items-center gap-1.5 tabular-nums">
          <Link href={links.detail(m.id)} className="inline-flex items-center gap-1 hover:text-primary" title="Liên kết, lý do, cây quyết định">
            <Link2 className="h-3 w-3" />{m.links ? `${m.links} liên kết` : 'Liên kết'}
          </Link>
          ·
          {m.source && <span className="font-mono">{m.source}</span>}
          {m.source && '·'}
          <span title={fmtDateTime(m.updatedAt)}>cập nhật {fmtAgo(m.updatedAt)}</span>
        </span>
      </div>
    </li>
  );
}

/** The list, on the Memory page and in a project's tab. */
export function MemoryList({ memories, projects, links, showProject }: { memories: MemoryCardData[]; projects: ProjectOption[]; links: Links; showProject?: boolean }) {
  return (
    <ul className="space-y-3">
      {memories.map(m => <MemoryCard key={m.id} m={m} projects={projects} links={links} showProject={showProject} />)}
    </ul>
  );
}
