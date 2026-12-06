import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Download, Trash2, X } from 'lucide-react';
import AdminHeader from '@/features/admin/components/AdminHeader';
import ConfirmButton from '@/features/brain/components/ConfirmButton';
import JsonView from '@/features/brain/components/JsonView';
import RecordItem from '@/features/brain/components/RecordItem';
import { requireAdmin } from '@/lib/authorization';
import { cn } from '@/lib/utils';
import { LOG_LEVELS, parseListQuery } from '@/features/brain/lib/input';
import { BrainError, getProject, listFiles, listLogs, listRecords, listSessions } from '@/features/brain/server/store';
import { brainOwner, logBrainAccess } from '@/features/admin/server/brain';
import {
  adminDeleteBrainFileAction, adminDeleteBrainLogsAction, adminDeleteBrainProjectAction, adminDeleteBrainRecordAction, adminDeleteBrainSessionAction,
} from '@/features/admin/actions/brain';
import { fmtAgo, fmtBytes, fmtCount, fmtDateTime } from '@/features/brain/components/format';
import { CARD, CursorPager, EMPTY, PAGE, PrivacyNote, ROW, Tabs, hrefWith } from '@/features/admin/components/brain/BrainAdminBits';

export const metadata = { title: 'Dự án Brain' };

const TABS = [
  { id: 'sessions', label: 'Phiên chat', what: 'danh sách phiên' },
  { id: 'data', label: 'Bản ghi', what: 'bản ghi' },
  { id: 'logs', label: 'Nhật ký', what: 'nhật ký' },
  { id: 'files', label: 'File', what: 'danh sách file' },
] as const;
type Tab = (typeof TABS)[number]['id'];

type Search = { tab?: string; cursor?: string; session?: string; q?: string; kind?: string; level?: string; source?: string };
type Props = { params: Promise<{ user: string; project: string }>; searchParams: Promise<Search> };

const DELETE_ICON = 'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-rose-500/10 hover:text-rose-500';
const INPUT = 'h-9 rounded-full border border-card-line bg-panel px-3 text-sm text-ink outline-none focus:border-primary';
const LEVEL_STYLE: Record<string, string> = {
  debug: 'bg-ink/[0.06] text-muted',
  info: 'bg-sky-500/10 text-sky-700 dark:text-sky-300',
  warn: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
  error: 'bg-rose-500/10 text-rose-700 dark:text-rose-300',
};

export default async function AdminBrainProjectPage({ params, searchParams }: Props) {
  const admin = await requireAdmin();
  const [{ user: userId, project: projectId }, sp] = await Promise.all([params, searchParams]);
  const owner = await brainOwner(userId);
  if (!owner) notFound();
  let project;
  try { project = await getProject(userId, projectId); } catch (e) {
    if (e instanceof BrainError && e.status === 404) notFound();
    throw e;
  }

  const tab: Tab = TABS.some(t => t.id === sp.tab) ? (sp.tab as Tab) : 'sessions';
  const base = `/admin/brain/${userId}/${projectId}`;
  const current: Search = { ...sp, tab: tab === 'sessions' ? undefined : tab, cursor: undefined };
  const link = (change: Partial<Search>) => hrefWith(base, current, change);
  const tabWhat = TABS.find(t => t.id === tab)!.what;
  await logBrainAccess({
    admin: { id: admin.id!, name: admin.name }, owner, action: 'view',
    what: `${tabWhat}${sp.session ? ` của phiên “${sp.session}”` : ''} của dự án “${project.name}”`,
    link: hrefWith(base, {}, { tab: current.tab, session: sp.session }), detail: { projectId },
  });

  const q = parseListQuery(new URLSearchParams(Object.entries({
    limit: '50', cursor: sp.cursor, session: sp.session, q: sp.q,
    ...(tab === 'data' ? { kind: sp.kind } : {}),
    ...(tab === 'logs' ? { level: sp.level, source: sp.source } : {}),
  }).filter(([, v]) => v) as [string, string][]));
  const query = q.ok ? q.value : null;
  const ownerName = owner.name ?? owner.email ?? 'Người dùng';

  return (
    <>
      <AdminHeader breadcrumb={[
        { label: 'Studio', href: '/admin/overview' }, { label: 'Brain', href: '/admin/brain' },
        { label: ownerName, href: `/admin/brain/${userId}` }, { label: project.name },
      ]} />
      <div className={PAGE}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-zinc-800 dark:text-white font-display">{project.name}</h1>
            <p className="mt-1 text-sm text-muted">
              Của <Link href={`/admin/brain/${userId}`} className="text-primary hover:underline">{ownerName}</Link>
              {project.status ? ` · ${project.status}` : ''} · hoạt động {fmtAgo(project.lastActiveAt)} · tạo {fmtDateTime(project.createdAt)}
            </p>
            {project.fingerprints.length > 0 && (
              <p className="mt-1 truncate font-mono text-xs text-muted" title={project.fingerprints.join('\n')}>{project.fingerprints.join(' · ')}</p>
            )}
          </div>
          <ConfirmButton title="Xoá dự án" done="Đã xoá dự án" after={`/admin/brain/${userId}`}
            confirmText={`Xoá dự án “${project.name}” của ${ownerName} cùng mọi phiên, bản ghi, nhật ký, file và memory của nó? Không hoàn tác được.`}
            action={adminDeleteBrainProjectAction.bind(null, userId, projectId)}
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium text-rose-600 hover:bg-rose-500/10">
            <Trash2 className="h-4 w-4" /> Xoá dự án
          </ConfirmButton>
        </div>

        <PrivacyNote />

        <Tabs tabs={TABS.map(t => ({ ...t, count: project.counts[t.id === 'data' ? 'records' : t.id] }))} active={tab}
          href={id => hrefWith(base, {}, { tab: id === 'sessions' ? undefined : id, session: sp.session })} />

        {sp.session && tab !== 'sessions' && (
          <p className="flex items-center gap-2 text-sm text-muted">
            Chỉ phiên <span className="font-mono text-ink">{sp.session}</span>
            <Link href={link({ session: undefined })} className="flex items-center gap-0.5 text-primary hover:underline"><X className="h-3.5 w-3.5" /> bỏ lọc</Link>
          </p>
        )}

        {!query ? <p className={EMPTY}>Bộ lọc không hợp lệ.</p> : (
          tab === 'sessions' ? <Sessions userId={userId} projectId={projectId} query={query} base={base} next={c => link({ cursor: c })} />
          : tab === 'data' ? <Records userId={userId} projectId={projectId} query={query} sp={sp} base={base} next={c => link({ cursor: c })} />
          : tab === 'logs' ? <Logs userId={userId} projectId={projectId} query={query} sp={sp} base={base} total={project.counts.logs} next={c => link({ cursor: c })} />
          : <Files userId={userId} projectId={projectId} query={query} next={c => link({ cursor: c })} />
        )}
      </div>
    </>
  );
}

type Q = Extract<ReturnType<typeof parseListQuery>, { ok: true }>['value'];
type Part = { userId: string; projectId: string; query: Q; next: (c?: string) => string };

async function Sessions({ userId, projectId, query, base, next }: Part & { base: string }) {
  const { items, nextCursor } = await listSessions(userId, projectId, query);
  return (
    <div className={CARD}>
      {items.length === 0 ? <p className={EMPTY}>Chưa có phiên nào.</p> : (
        <ul className="divide-y divide-card-line/70">
          {items.map(s => (
            <li key={s.id} className={ROW}>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-ink">{s.title ?? s.key}</span>
                <span className="block truncate text-xs text-muted">
                  <span className="font-mono">{s.key}</span> · {fmtDateTime(s.startedAt)} → {fmtAgo(s.lastAt)}{s.endedAt ? ' · đã kết thúc' : ''}
                </span>
              </span>
              <span className="hidden shrink-0 gap-3 text-xs sm:flex">
                <Link className="text-primary hover:underline" href={hrefWith(base, {}, { tab: 'data', session: s.key })}>{fmtCount(s.counts.records)} bản ghi</Link>
                <Link className="text-primary hover:underline" href={hrefWith(base, {}, { tab: 'logs', session: s.key })}>{fmtCount(s.counts.logs)} nhật ký</Link>
                <Link className="text-primary hover:underline" href={hrefWith(base, {}, { tab: 'files', session: s.key })}>{fmtCount(s.counts.files)} file</Link>
              </span>
              <ConfirmButton title="Xoá phiên" className={DELETE_ICON} done="Đã xoá phiên"
                confirmText={`Xoá phiên “${s.key}” cùng bản ghi, nhật ký và file của nó? Không hoàn tác được.`}
                action={adminDeleteBrainSessionAction.bind(null, userId, projectId, s.key)}>
                <Trash2 className="h-4 w-4" />
              </ConfirmButton>
            </li>
          ))}
        </ul>
      )}
      <CursorPager next={nextCursor} href={next} />
    </div>
  );
}

async function Records({ userId, projectId, query, sp, base, next }: Part & { sp: Search; base: string }) {
  const { items, nextCursor } = await listRecords(userId, projectId, query);
  return (
    <div className="space-y-3">
      <form action={base} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="tab" value="data" />
        {sp.session && <input type="hidden" name="session" value={sp.session} />}
        <input name="kind" defaultValue={sp.kind} placeholder="kind" aria-label="Loại bản ghi" className={cn(INPUT, 'w-40')} />
        <button className="ui-pill ui-pill-glass h-9">Lọc</button>
      </form>
      {items.length === 0 ? <div className={CARD}><p className={EMPTY}>Không có bản ghi nào.</p></div> : (
        <div className="space-y-3">
          {items.map(r => (
            <RecordItem key={r.id} record={r} showSession fullDate actions={
              <ConfirmButton title="Xoá bản ghi" className={DELETE_ICON} done="Đã xoá bản ghi" confirmText="Xoá bản ghi này? Không hoàn tác được."
                action={adminDeleteBrainRecordAction.bind(null, userId, projectId, r.id)}>
                <Trash2 className="h-4 w-4" />
              </ConfirmButton>
            } />
          ))}
        </div>
      )}
      <CursorPager next={nextCursor} href={next} />
    </div>
  );
}

async function Logs({ userId, projectId, query, sp, base, total, next }: Part & { sp: Search; base: string; total: number }) {
  const { items, nextCursor } = await listLogs(userId, projectId, query);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <form action={base} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="tab" value="logs" />
          {sp.session && <input type="hidden" name="session" value={sp.session} />}
          <select name="level" defaultValue={sp.level ?? ''} aria-label="Mức" className={INPUT}>
            <option value="">Mọi mức</option>
            {LOG_LEVELS.map(l => <option key={l} value={l.toLowerCase()}>{l.toLowerCase()} trở lên</option>)}
          </select>
          <input name="source" defaultValue={sp.source} placeholder="source" aria-label="Nguồn" className={cn(INPUT, 'w-36')} />
          <input name="q" defaultValue={sp.q} placeholder="Tìm trong message…" aria-label="Tìm trong message" className={cn(INPUT, 'w-56')} />
          <button className="ui-pill ui-pill-glass h-9">Lọc</button>
        </form>
        {total > 0 && (
          <ConfirmButton title="Xoá toàn bộ nhật ký" done="Đã xoá nhật ký" confirmText={`Xoá cả ${fmtCount(total)} dòng nhật ký của dự án này? Không hoàn tác được.`}
            action={adminDeleteBrainLogsAction.bind(null, userId, projectId)}
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium text-rose-600 hover:bg-rose-500/10">
            <Trash2 className="h-4 w-4" /> Xoá toàn bộ nhật ký
          </ConfirmButton>
        )}
      </div>
      <div className={CARD}>
        {items.length === 0 ? <p className={EMPTY}>Không có dòng nhật ký nào.</p> : (
          <ul className="divide-y divide-card-line/70">
            {items.map(l => (
              <li key={l.id}>
                <details className="group">
                  <summary className={cn('flex list-none items-start gap-3 px-5 py-2.5 text-sm', l.data != null ? 'cursor-pointer hover:bg-ink/[0.03]' : 'cursor-default')}>
                    <span className="w-[8.5rem] shrink-0 pt-0.5 text-xs tabular-nums text-muted">{fmtDateTime(l.at)}</span>
                    <span className={cn('shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase', LEVEL_STYLE[l.level])}>{l.level}</span>
                    {l.source && <span className="hidden shrink-0 pt-0.5 font-mono text-xs text-muted sm:inline">{l.source}</span>}
                    <span className="min-w-0 flex-1 break-words text-ink">{l.message}</span>
                    {l.session && <span className="hidden shrink-0 pt-0.5 font-mono text-xs text-muted md:inline">{l.session}</span>}
                  </summary>
                  {l.data != null && <div className="px-5 pb-3 sm:pl-[10.25rem]"><JsonView value={l.data} /></div>}
                </details>
              </li>
            ))}
          </ul>
        )}
        <CursorPager next={nextCursor} href={next} />
      </div>
    </div>
  );
}

async function Files({ userId, projectId, query, next }: Part) {
  const { items, nextCursor } = await listFiles(userId, projectId, query);
  return (
    <div className={CARD}>
      {items.length === 0 ? <p className={EMPTY}>Không có file nào.</p> : (
        <ul className="divide-y divide-card-line/70">
          {items.map(f => (
            <li key={f.id} className={ROW}>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-ink">{f.name}</span>
                <span className="block truncate text-xs text-muted">
                  {f.kind ? `${f.kind} · ` : ''}{f.session ? `phiên ${f.session} · ` : ''}{fmtBytes(f.size)} · {f.mime} · {fmtAgo(f.createdAt)}
                  {f.note ? ` · ${f.note}` : ''}
                </span>
              </span>
              <a href={`/api/admin/brain/${userId}/${projectId}/files/${f.id}`} title="Tải về" aria-label={`Tải ${f.name}`}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-ink/[0.06] hover:text-ink">
                <Download className="h-4 w-4" />
              </a>
              <ConfirmButton title="Xoá file" className={DELETE_ICON} done="Đã xoá file" confirmText={`Xoá file “${f.name}”? Không hoàn tác được.`}
                action={adminDeleteBrainFileAction.bind(null, userId, projectId, f.id)}>
                <Trash2 className="h-4 w-4" />
              </ConfirmButton>
            </li>
          ))}
        </ul>
      )}
      <CursorPager next={nextCursor} href={next} />
    </div>
  );
}
