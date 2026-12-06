import { notFound } from 'next/navigation';
import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowLeft, Paperclip, ScrollText } from 'lucide-react';
import { auth } from '@/auth';
import { cn } from '@/lib/utils';
import { BRAIN_LIMITS, decodeSegment, parseListQuery, parseSessionKey } from '@/features/brain/lib/input';
import { BrainError, getProject, getSession, listFiles, listLogs, listRecords } from '@/features/brain/server/store';
import FileList from '@/features/brain/components/FileList';
import FileUploader from '@/features/brain/components/FileUploader';
import { fmtCount, fmtDateTime, fmtTime } from '@/features/brain/components/format';
import RecordItem from '@/features/brain/components/RecordItem';
import { brainLinks, redirectToLogin } from '@/features/brain/server/base';
import { BRAIN_PAGE } from '@/features/brain/components/BrainShell';

export const metadata: Metadata = { title: 'Phiên chat' };

type Props = { params: Promise<{ project: string; session: string }>; searchParams: Promise<{ cursor?: string; logs?: string }> };

const LEVEL_DOT: Record<string, string> = { debug: 'bg-zinc-400', info: 'bg-sky-500', warn: 'bg-amber-500', error: 'bg-rose-500' };

export default async function BrainSessionPage({ params, searchParams }: Props) {
  const [auth_, links] = await Promise.all([auth(), brainLinks()]);
  const { project: projectId, session: rawKey } = await params;
  const key = parseSessionKey(decodeSegment(rawKey));
  if (!key.ok) notFound();
  const base = links.href(`/${projectId}/sessions/${encodeURIComponent(key.value)}`);
  if (!auth_?.user?.id) return redirectToLogin(base);
  const userId = auth_.user.id;
  const sp = await searchParams;
  const withLogs = sp.logs === '1';

  let project, session;
  try {
    [project, session] = await Promise.all([getProject(userId, projectId), getSession(userId, projectId, key.value)]);
  } catch (e) {
    if (e instanceof BrainError && e.status === 404) notFound();
    throw e;
  }

  const q = parseListQuery(new URLSearchParams({ limit: '200', order: 'asc', ...(sp.cursor ? { cursor: sp.cursor } : {}) }));
  if (!q.ok) notFound();
  const fq = parseListQuery(new URLSearchParams({ limit: '50' }));
  const [records, files] = await Promise.all([
    listRecords(userId, projectId, q.value, { session: key.value }),
    fq.ok ? listFiles(userId, projectId, fq.value, { session: key.value }) : { items: [], nextCursor: null },
  ]);

  // Logs between the first and last record on this page, to slot in by time.
  type Row = { type: 'record'; at: number; r: (typeof records.items)[number] } | { type: 'log'; at: number; l: Awaited<ReturnType<typeof listLogs>>['items'][number] };
  let rows: Row[] = records.items.map(r => ({ type: 'record', at: new Date(r.createdAt).getTime(), r }));
  if (withLogs) {
    const first = records.items[0]?.createdAt;
    const lastOfPage = records.nextCursor ? records.items[records.items.length - 1]?.createdAt : undefined;
    const lq = parseListQuery(new URLSearchParams({
      session: key.value, order: 'asc', limit: '200',
      ...(sp.cursor && first ? { since: new Date(first).toISOString() } : {}),
      ...(lastOfPage ? { until: new Date(lastOfPage).toISOString() } : {}),
    }));
    if (lq.ok) {
      const logs = await listLogs(userId, projectId, lq.value);
      rows = [...rows, ...logs.items.map(l => ({ type: 'log' as const, at: new Date(l.at).getTime(), l }))].sort((a, b) => a.at - b.at);
    }
  }

  const toggle = withLogs ? base : `${base}?logs=1`;

  return (
    <div className={BRAIN_PAGE}>
      <Link href={links.href(`/${projectId}`)} className="ui-eyebrow mb-4 hover:text-zinc-800 dark:hover:text-white"><ArrowLeft className="h-4 w-4" /> {project.name}</Link>
      <h1 className="text-2xl font-display font-bold text-zinc-800 dark:text-white tracking-tight break-words">{session.title ?? session.key}</h1>
      <p className="text-zinc-500 mt-2 text-sm tabular-nums">
        {session.title && <span className="font-mono">{session.key} · </span>}
        {fmtDateTime(session.startedAt)} → {fmtDateTime(session.lastAt)} · {fmtCount(session.counts.records)} bản ghi · {fmtCount(session.counts.logs)} log
        {session.counts.files > 0 && ` · ${fmtCount(session.counts.files)} file`}
        {session.endedAt && ' · đã kết thúc'}
      </p>
      <div className="mt-4 mb-8 flex flex-wrap gap-2">
        {session.counts.logs > 0 && (
          <Link href={toggle} className={cn('ui-pill ui-pill-glass h-9 text-sm', withLogs && 'text-primary')}>
            <ScrollText className="h-4 w-4" /> {withLogs ? 'Ẩn nhật ký' : 'Hiện nhật ký xen kẽ'}
          </Link>
        )}
        {session.counts.logs > 0 && (
          <Link href={`${links.href(`/${projectId}`)}?tab=logs&session=${encodeURIComponent(key.value)}`} className="ui-pill ui-pill-glass h-9 text-sm">Mở bảng nhật ký</Link>
        )}
      </div>

      {/* The session's files: open when it has some, a closed "attach" otherwise. */}
      <details open={files.items.length > 0} className="group mb-8">
        <summary className="mb-3 flex cursor-pointer list-none items-center gap-2 text-sm font-semibold text-zinc-700 dark:text-slate-200">
          <Paperclip className="h-4 w-4" /> {files.items.length > 0 ? `File của phiên (${fmtCount(session.counts.files)})` : 'Đính kèm file vào phiên'}
        </summary>
        <div className="space-y-3">
          {files.items.length > 0 && <FileList files={files.items} projectId={projectId} />}
          <FileUploader projectId={projectId} session={key.value} maxBytes={BRAIN_LIMITS.fileBytes} perRequest={BRAIN_LIMITS.filesPerRequest} />
        </div>
      </details>

      {rows.length === 0 ? <p className="py-16 text-center text-sm text-zinc-500">Phiên này chưa có bản ghi nào.</p> : (
        <ul className="space-y-5">
          {rows.map(row => row.type === 'record'
            ? <RecordItem key={row.r.id} record={row.r} />
            : (
              <li key={row.l.id} className="flex items-start gap-2.5 pl-11 text-xs text-zinc-500">
                <span className={cn('mt-1 h-2 w-2 shrink-0 rounded-full', LEVEL_DOT[row.l.level])} />
                <span className="tabular-nums">{fmtTime(row.l.at)}</span>
                {row.l.source && <span className="font-mono">{row.l.source}</span>}
                <span className={cn('min-w-0 break-words', row.l.level === 'error' && 'text-rose-600', row.l.level === 'warn' && 'text-amber-700 dark:text-amber-300')}>{row.l.message}</span>
              </li>
            ))}
        </ul>
      )}
      {records.nextCursor && (
        <div className="mt-8 text-center">
          <Link href={`${base}?${new URLSearchParams({ cursor: records.nextCursor, ...(withLogs ? { logs: '1' } : {}) })}`} className="ui-pill ui-pill-glass">Tiếp theo</Link>
        </div>
      )}
    </div>
  );
}
