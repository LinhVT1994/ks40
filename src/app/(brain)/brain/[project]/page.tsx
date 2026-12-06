import { notFound } from 'next/navigation';
import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowLeft, Trash2 } from 'lucide-react';
import { auth } from '@/auth';
import { cn } from '@/lib/utils';
import { BRAIN_LIMITS, LOG_LEVELS, parseListQuery } from '@/features/brain/lib/input';
import { BrainError, getProject, listLogs, listMemories, listProjects, listFiles, listRecords, listSessions, timelineData } from '@/features/brain/server/store';
import FileList from '@/features/brain/components/FileList';
import { MemoryComposer, MemoryList } from '@/features/brain/components/Memory';
import FileUploader from '@/features/brain/components/FileUploader';
import { buildTimeline } from '@/features/brain/lib/timeline';
import SessionGraph from '@/features/brain/components/SessionGraph';
import { deleteRecordAction, deleteSessionAction } from '@/features/brain/actions';
import { fmtAgo, fmtCount, fmtDateTime } from '@/features/brain/components/format';
import JsonView from '@/features/brain/components/JsonView';
import RecordItem from '@/features/brain/components/RecordItem';
import ConfirmButton from '@/features/brain/components/ConfirmButton';
import ProjectSettings from '@/features/brain/components/ProjectSettings';
import { brainLinks, redirectToLogin } from '@/features/brain/server/base';
import { BRAIN_PAGE } from '@/features/brain/components/BrainShell';

export const metadata: Metadata = { title: 'Dự án' };

const PROJECT_PICKER = (() => { const q = parseListQuery(new URLSearchParams({ limit: '200' })); if (!q.ok) throw new Error(q.error); return q.value; })();

const TABS = [
  { id: 'sessions', label: 'Phiên chat' },
  { id: 'graph', label: 'Bản đồ phiên' },
  { id: 'data', label: 'Dữ liệu' },
  { id: 'files', label: 'File' },
  { id: 'memory', label: 'Memory' },
  { id: 'logs', label: 'Nhật ký' },
  { id: 'settings', label: 'Cài đặt' },
] as const;
type Tab = (typeof TABS)[number]['id'];

type Search = { tab?: string; cursor?: string; level?: string; source?: string; q?: string; kind?: string; session?: string };
type Props = { params: Promise<{ project: string }>; searchParams: Promise<Search> };

const LEVEL_STYLE: Record<string, string> = {
  debug: 'bg-zinc-100 text-zinc-500 dark:bg-white/5',
  info: 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300',
  warn: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
  error: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300',
};

/** A link to this page with some query values changed; undefined/"" drops a value. */
function hrefWith(base: string, current: Search, change: Partial<Search>) {
  const next = { ...current, ...change };
  const sp = new URLSearchParams(Object.entries(next).filter(([, v]) => v) as [string, string][]);
  const s = sp.toString();
  return s ? `${base}?${s}` : base;
}

export default async function BrainProjectPage({ params, searchParams }: Props) {
  const [session, links] = await Promise.all([auth(), brainLinks()]);
  const { project: projectId } = await params;
  if (!session?.user?.id) return redirectToLogin(links.href(`/${projectId}`));
  const userId = session.user.id;
  const sp = await searchParams;
  const tab: Tab = TABS.some(t => t.id === sp.tab) ? (sp.tab as Tab) : 'sessions';
  const base = links.href(`/${projectId}`);

  let project;
  try { project = await getProject(userId, projectId); } catch (e) {
    if (e instanceof BrainError && e.status === 404) notFound();
    throw e;
  }

  const query = (extra: Record<string, string | undefined>) => {
    const q = parseListQuery(new URLSearchParams(Object.entries({ limit: '50', cursor: sp.cursor, ...extra }).filter(([, v]) => v) as [string, string][]));
    return q.ok ? q.value : null;
  };

  return (
    <div className={BRAIN_PAGE}>
      <Link href={links.href('/')} className="ui-eyebrow mb-4 hover:text-zinc-800 dark:hover:text-white"><ArrowLeft className="h-4 w-4" /> Dự án</Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-display font-bold text-zinc-800 dark:text-white tracking-tight">{project.name}</h1>
        {project.status && <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">{project.status}</span>}
      </div>
      <p className="text-zinc-500 mt-2 mb-6 text-sm tabular-nums">
        {fmtCount(project.counts.sessions)} phiên · {fmtCount(project.counts.records)} bản ghi · {fmtCount(project.counts.logs)} dòng nhật ký{project.counts.files > 0 && ` · ${fmtCount(project.counts.files)} file`} · hoạt động {fmtAgo(project.lastActiveAt)}
      </p>

      <nav className="ui-segmented mb-6" aria-label="Phần của dự án">
        {TABS.map(t => (
          <Link key={t.id} href={t.id === 'sessions' ? base : `${base}?tab=${t.id}`} aria-current={tab === t.id ? 'page' : undefined}>{t.label}</Link>
        ))}
      </nav>

      {tab === 'sessions' && await (async () => {
        const q = query({});
        const page = q ? await listSessions(userId, projectId, q) : { items: [], nextCursor: null };
        if (page.items.length === 0) return <p className="py-16 text-center text-sm text-zinc-500">Chưa có phiên chat nào.</p>;
        return (
          <>
            <ul className="space-y-2">
              {page.items.map(s => (
                <li key={s.id} className="ui-panel flex items-center gap-3 px-4 py-3">
                  <Link href={`${base}/sessions/${encodeURIComponent(s.key)}`} className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-zinc-800 dark:text-white">{s.title ?? s.key}</p>
                    <p className="mt-0.5 truncate text-xs text-zinc-500 tabular-nums">
                      {s.title && <span className="font-mono">{s.key} · </span>}
                      {fmtDateTime(s.startedAt)} → {fmtAgo(s.lastAt)} · {fmtCount(s.counts.records)} bản ghi · {fmtCount(s.counts.logs)} log
                      {s.endedAt && ' · đã kết thúc'}
                    </p>
                  </Link>
                  <ConfirmButton title="Xoá phiên" confirmText={`Xoá phiên “${s.title ?? s.key}” cùng bản ghi và nhật ký của nó?`} done="Đã xoá phiên"
                    action={deleteSessionAction.bind(null, projectId, s.key)}
                    className="ui-icon-button shrink-0 text-zinc-400 hover:text-rose-600">
                    <Trash2 className="h-4 w-4" />
                  </ConfirmButton>
                </li>
              ))}
            </ul>
            {page.nextCursor && <div className="mt-6 text-center"><Link href={hrefWith(base, sp, { cursor: page.nextCursor })} className="ui-pill ui-pill-glass">Trang sau</Link></div>}
          </>
        );
      })()}

      {tab === 'graph' && await (async () => {
        const t = buildTimeline(await timelineData(userId, projectId));
        if (t.rows.length === 0) return <p className="py-16 text-center text-sm text-zinc-500">Chưa có gì để vẽ.</p>;
        return (
          <>
            <p className="mb-4 text-sm text-zinc-500">Lịch sử dự án như một cây git, mới nhất ở trên. Mỗi phiên chat là một nhánh, mỗi chấm là một lượt bản ghi gửi liền nhau.</p>
            <SessionGraph {...t} base={base} />
          </>
        );
      })()}

      {tab === 'data' && await (async () => {
        const q = query({ kind: sp.kind });
        const page = q ? await listRecords(userId, projectId, q, 'loose') : { items: [], nextCursor: null };
        return (
          <>
            <p className="mb-4 text-sm text-zinc-500">Bản ghi không thuộc phiên chat nào, như trạng thái dự án hay ghi chú. Mới nhất ở trên.</p>
            {sp.kind && <p className="mb-4 text-sm">Đang lọc <code className="text-primary">kind={sp.kind}</code> · <Link className="text-primary hover:underline" href={hrefWith(base, sp, { kind: undefined, cursor: undefined })}>bỏ lọc</Link></p>}
            {page.items.length === 0 ? <p className="py-16 text-center text-sm text-zinc-500">Chưa có dữ liệu nào.</p> : (
              <ul className="space-y-3">
                {page.items.map(r => (
                  <RecordItem key={r.id} record={r} fullDate actions={
                    <ConfirmButton title="Xoá bản ghi" confirmText="Xoá bản ghi này?" done="Đã xoá"
                      action={deleteRecordAction.bind(null, projectId, r.id)}
                      className="ui-icon-button ml-auto text-zinc-400 hover:text-rose-600">
                      <Trash2 className="h-4 w-4" />
                    </ConfirmButton>
                  } />
                ))}
              </ul>
            )}
            {page.nextCursor && <div className="mt-6 text-center"><Link href={hrefWith(base, sp, { cursor: page.nextCursor })} className="ui-pill ui-pill-glass">Trang sau</Link></div>}
          </>
        );
      })()}

      {tab === 'files' && await (async () => {
        const q = query({ kind: sp.kind, q: sp.q });
        const page = q ? await listFiles(userId, projectId, q) : { items: [], nextCursor: null };
        return (
          <>
            <FileUploader projectId={projectId} maxBytes={BRAIN_LIMITS.fileBytes} perRequest={BRAIN_LIMITS.filesPerRequest} />
            <form action={base} className="mb-4 mt-6 flex flex-wrap items-center gap-2">
              <input type="hidden" name="tab" value="files" />
              <input name="q" defaultValue={sp.q ?? ''} placeholder="Tìm theo tên file…" className="h-9 w-64 rounded-full border border-line bg-white/70 dark:bg-white/5 px-3 text-sm" />
              <button className="ui-pill ui-pill-glass h-9">Tìm</button>
              {(sp.q || sp.kind) && <Link className="text-sm text-primary hover:underline" href={`${base}?tab=files`}>bỏ lọc</Link>}
            </form>
            {page.items.length === 0
              ? <p className="py-12 text-center text-sm text-zinc-500">{sp.q || sp.kind ? 'Không có file nào khớp.' : 'Chưa có file nào. Kéo file vào ô trên, hoặc gửi qua API.'}</p>
              : <FileList files={page.items} projectId={projectId} sessionHref={k => `${base}/sessions/${encodeURIComponent(k)}`} />}
            {page.nextCursor && <div className="mt-6 text-center"><Link href={hrefWith(base, sp, { cursor: page.nextCursor })} className="ui-pill ui-pill-glass">Trang sau</Link></div>}
          </>
        );
      })()}

      {tab === 'memory' && await (async () => {
        const q = query({ q: sp.q, limit: '100' });
        const [own, shared, all] = await Promise.all([
          q ? listMemories(userId, q, { project: projectId, includeGlobal: false }) : { items: [], nextCursor: null },
          q ? listMemories(userId, { ...q, limit: 20, cursor: null }, { project: null, pinned: true }) : { items: [], nextCursor: null },
          listProjects(userId, PROJECT_PICKER),
        ]);
        const options = all.items.map(p => ({ id: p.id, name: p.name }));
        const prefix = links.href('/x').slice(0, -2);
        // A shared memory this project has its own version of is not what applies here: leave it out.
        shared.items = shared.items.filter(m => !m.overriddenIn.some(o => o.project.id === projectId));
        return (
          <>
            <MemoryComposer projects={options} project={projectId} prefix={prefix} />
            <div className="mt-6">
              {own.items.length === 0
                ? <p className="py-10 text-center text-sm text-zinc-500">Dự án chưa có memory nào. Ghi lại quy ước, quyết định ở ô trên, hoặc để agent ghi qua <code className="text-xs">POST /api/brain/projects/{projectId}/memories</code>.</p>
                : <MemoryList memories={own.items} projects={options} links={{ prefix }} showProject={false} />}
            </div>
            {shared.items.length > 0 && (
              <>
                <h2 className="mb-3 mt-10 text-sm font-semibold text-zinc-700 dark:text-slate-200">Memory dùng chung đã ghim <span className="font-normal text-zinc-400">· agent cũng đọc những mục này</span></h2>
                <MemoryList memories={shared.items} projects={options} links={{ prefix }} />
              </>
            )}
          </>
        );
      })()}

      {tab === 'logs' && await (async () => {
        const q = query({ level: sp.level, source: sp.source, q: sp.q, session: sp.session });
        const page = q ? await listLogs(userId, projectId, q) : { items: [], nextCursor: null };
        return (
          <>
            <form action={base} className="mb-4 flex flex-wrap items-center gap-2">
              <input type="hidden" name="tab" value="logs" />
              <select name="level" defaultValue={sp.level ?? ''} className="h-9 rounded-full border border-line bg-white/70 dark:bg-white/5 px-3 text-sm">
                <option value="">Mọi mức</option>
                {LOG_LEVELS.map(l => <option key={l} value={l.toLowerCase()}>{l.toLowerCase()} trở lên</option>)}
              </select>
              <input name="source" defaultValue={sp.source ?? ''} placeholder="source" className="h-9 w-36 rounded-full border border-line bg-white/70 dark:bg-white/5 px-3 text-sm" />
              <input name="session" defaultValue={sp.session ?? ''} placeholder="phiên" className="h-9 w-36 rounded-full border border-line bg-white/70 dark:bg-white/5 px-3 text-sm" />
              <input name="q" defaultValue={sp.q ?? ''} placeholder="Tìm trong message…" className="h-9 w-56 rounded-full border border-line bg-white/70 dark:bg-white/5 px-3 text-sm" />
              <button className="ui-pill ui-pill-glass h-9">Lọc</button>
            </form>
            {!q && <p className="mb-4 text-sm text-rose-600">Bộ lọc không hợp lệ.</p>}
            {page.items.length === 0 ? <p className="py-16 text-center text-sm text-zinc-500">Không có dòng nhật ký nào.</p> : (
              <div className="ui-panel overflow-hidden">
                <ul className="divide-y divide-line">
                  {page.items.map(l => (
                    <li key={l.id}>
                      <details className="group">
                        <summary className={cn('flex cursor-pointer list-none items-start gap-3 px-4 py-2.5 text-sm hover:bg-zinc-500/5', !l.data && 'cursor-default')}>
                          <span className="w-[8.5rem] shrink-0 pt-0.5 text-xs text-zinc-500 tabular-nums">{fmtDateTime(l.at)}</span>
                          <span className={cn('shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase', LEVEL_STYLE[l.level])}>{l.level}</span>
                          {l.source && <span className="hidden shrink-0 pt-0.5 font-mono text-xs text-zinc-500 sm:inline">{l.source}</span>}
                          <span className="min-w-0 flex-1 break-words text-zinc-800 dark:text-slate-100">{l.message}</span>
                          {l.session && <Link href={`${base}/sessions/${encodeURIComponent(l.session)}`} className="hidden shrink-0 pt-0.5 font-mono text-xs text-primary hover:underline md:inline">{l.session}</Link>}
                        </summary>
                        {l.data != null && <div className="px-4 pb-3 sm:pl-[10.25rem]"><JsonView value={l.data} /></div>}
                      </details>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {page.nextCursor && <div className="mt-6 text-center"><Link href={hrefWith(base, sp, { cursor: page.nextCursor })} className="ui-pill ui-pill-glass">Cũ hơn</Link></div>}
          </>
        );
      })()}

      {tab === 'settings' && await (async () => {
        const q = parseListQuery(new URLSearchParams({ limit: '200' }));
        const all = q.ok ? await listProjects(userId, q.value) : { items: [] };
        return <ProjectSettings home={links.href('/')} project={project} others={all.items.filter(p => p.id !== projectId).map(p => ({ id: p.id, name: p.name }))} />;
      })()}
    </div>
  );
}
