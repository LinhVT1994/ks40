import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronRight, Download, Network, Search, Trash2 } from 'lucide-react';
import AdminHeader from '@/features/admin/components/AdminHeader';
import Avatar from '@/components/shared/Avatar';
import ConfirmButton from '@/features/brain/components/ConfirmButton';
import { requireAdmin } from '@/lib/authorization';
import { cn } from '@/lib/utils';
import { parseListQuery } from '@/features/brain/lib/input';
import { listAllFiles, listMemories, listProjects, usage } from '@/features/brain/server/store';
import { brainOwner, logBrainAccess } from '@/features/admin/server/brain';
import { adminDeleteBrainFileAction, adminDeleteBrainProjectAction } from '@/features/admin/actions/brain';
import { fmtAgo, fmtBytes, fmtCount, fmtDateTime } from '@/features/brain/components/format';
import AdminMemoryItem from '@/features/admin/components/brain/AdminMemoryItem';
import { CARD, CursorPager, EMPTY, OpenInBrain, PAGE, PrivacyNote, ROW, Stat, Tabs, hrefWith } from '@/features/admin/components/brain/BrainAdminBits';

export const metadata = { title: 'Brain của người dùng' };

const TABS = [
  { id: 'projects', label: 'Dự án', what: 'danh sách dự án' },
  { id: 'memory', label: 'Memory', what: 'memory' },
  { id: 'files', label: 'File', what: 'danh sách file' },
] as const;
type Tab = (typeof TABS)[number]['id'];

type Search = { tab?: string; q?: string; cursor?: string; superseded?: string };
type Props = { params: Promise<{ user: string }>; searchParams: Promise<Search> };

const DELETE_ICON = 'flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-rose-500/10 hover:text-rose-500';

export default async function AdminBrainUserPage({ params, searchParams }: Props) {
  const admin = await requireAdmin();
  const [{ user: userId }, sp] = await Promise.all([params, searchParams]);
  const owner = await brainOwner(userId);
  if (!owner) notFound();

  const tab: Tab = TABS.some(t => t.id === sp.tab) ? (sp.tab as Tab) : 'projects';
  const base = `/admin/brain/${userId}`;
  const here = hrefWith(base, {}, { tab: tab === 'projects' ? undefined : tab });
  await logBrainAccess({ admin: { id: admin.id!, name: admin.name }, owner, action: 'view', what: TABS.find(t => t.id === tab)!.what, link: here });

  const q = parseListQuery(new URLSearchParams(Object.entries({ limit: '50', cursor: sp.cursor, q: sp.q }).filter(([, v]) => v) as [string, string][]));
  const query = q.ok ? q.value : null;
  const { usage: u, limits } = await usage(userId);
  const link = (change: Partial<Search>) => hrefWith(base, { tab: tab === 'projects' ? undefined : tab, q: sp.q, superseded: sp.superseded }, { cursor: undefined, ...change });

  return (
    <>
      <AdminHeader breadcrumb={[{ label: 'Studio', href: '/admin/overview' }, { label: 'Brain', href: '/admin/brain' }, { label: owner.name ?? owner.email ?? 'Người dùng' }]} />
      <div className={PAGE}>
        <div className="flex flex-wrap items-center gap-4">
          <Avatar src={owner.image} name={owner.name} size={48} />
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-zinc-800 dark:text-white font-display">{owner.name ?? 'Chưa đặt tên'}</h1>
            <p className="text-sm text-muted">{owner.email} · {owner.role}{owner.status === 'LOCKED' ? ' · đã khoá' : ''}</p>
          </div>
          <OpenInBrain user={userId} className="ml-auto h-9" />
          <Link href={`/admin/brain/map?user=${userId}`} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-card-line px-4 text-sm font-medium text-ink hover:bg-ink/[0.05]"><Network className="h-4 w-4" aria-hidden="true" /> Bản đồ</Link>
        </div>

        <PrivacyNote />

        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Stat label="Dự án" value={fmtCount(u.projects)} sub={`/ ${fmtCount(limits.projects)}`} />
          <Stat label="Memory" value={fmtCount(u.memories)} sub={`/ ${fmtCount(limits.memories)}`} />
          <Stat label="Bản ghi" value={fmtCount(u.records)} sub={`${fmtBytes(u.recordBytes)} / ${fmtBytes(limits.recordBytes)}`} />
          <Stat label="Nhật ký" value={fmtCount(u.logs)} sub={`/ ${fmtCount(limits.logs)} · giữ ${limits.logRetentionDays} ngày`} />
          <Stat label="File" value={fmtCount(u.files)} sub={`${fmtBytes(u.fileBytes)} / ${fmtBytes(limits.fileBytes)}`} />
        </div>

        <div className="flex flex-wrap items-end justify-between gap-3">
          <Tabs tabs={TABS.map(t => ({ ...t, count: t.id === 'projects' ? u.projects : t.id === 'memory' ? u.memories : u.files }))}
            active={tab} href={id => hrefWith(base, {}, { tab: id === 'projects' ? undefined : id })} />
          <form className="relative" action={base}>
            {tab !== 'projects' && <input type="hidden" name="tab" value={tab} />}
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <input name="q" defaultValue={sp.q} placeholder="Tìm…" aria-label="Tìm trong mục này"
              className="h-9 w-60 rounded-full border border-card-line bg-panel pl-9 pr-4 text-sm text-ink outline-none focus:border-primary" />
          </form>
        </div>

        {!query ? <p className={EMPTY}>Tìm kiếm chưa hợp lệ.</p>
          : tab === 'projects' ? <Projects userId={userId} query={query} next={c => link({ cursor: c })} />
          : tab === 'memory' ? <Memories userId={userId} query={query} superseded={sp.superseded === 'only' ? 'only' : 'exclude'} link={link} />
          : <Files userId={userId} query={query} next={c => link({ cursor: c })} />}
      </div>
    </>
  );
}

type Q = NonNullable<Extract<ReturnType<typeof parseListQuery>, { ok: true }>['value']>;

async function Projects({ userId, query, next }: { userId: string; query: Q; next: (c?: string) => string }) {
  const { items, nextCursor } = await listProjects(userId, query);
  return (
    <div className={CARD}>
      {items.length === 0 ? <p className={EMPTY}>Không có dự án nào.</p> : (
        <ul className="divide-y divide-card-line/70">
          {items.map(p => (
            <li key={p.id} className={ROW}>
              <Link href={`/admin/brain/${userId}/${p.id}`} className="group flex min-w-0 flex-1 items-center gap-4">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-ink group-hover:text-primary">{p.name}</span>
                  <span className="block truncate text-xs text-muted">
                    {p.status ? `${p.status} · ` : ''}{fmtCount(p.counts.sessions)} phiên · {fmtCount(p.counts.records)} bản ghi · {fmtCount(p.counts.logs)} nhật ký · {fmtCount(p.counts.files)} file
                  </span>
                </span>
                <span className="shrink-0 text-xs text-muted" title={fmtDateTime(p.lastActiveAt)}>{fmtAgo(p.lastActiveAt)}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
              </Link>
              <ConfirmButton title="Xoá dự án" className={DELETE_ICON} done="Đã xoá dự án"
                confirmText={`Xoá dự án “${p.name}” cùng mọi phiên, bản ghi, nhật ký, file và memory của nó? Không hoàn tác được.`}
                action={adminDeleteBrainProjectAction.bind(null, userId, p.id)}>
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

async function Memories({ userId, query, superseded, link }: { userId: string; query: Q; superseded: 'exclude' | 'only'; link: (c: Partial<Search>) => string }) {
  const { items, nextCursor } = await listMemories(userId, query, { superseded });
  return (
    <div className="space-y-3">
      <div className="flex gap-2 text-sm">
        {(['exclude', 'only'] as const).map(s => (
          <Link key={s} href={link({ superseded: s === 'only' ? 'only' : undefined })}
            className={cn('rounded-full px-3 py-1', s === superseded ? 'bg-ink/[0.08] font-medium text-ink' : 'text-muted hover:text-ink')}>
            {s === 'only' ? 'Đã bị thay thế' : 'Đang dùng'}
          </Link>
        ))}
      </div>
      <div className={CARD}>
        {items.length === 0 ? <p className={EMPTY}>Không có memory nào.</p> : (
          <ul className="divide-y divide-card-line/70">
            {items.map(m => <li key={m.id}><AdminMemoryItem userId={userId} m={m} /></li>)}
          </ul>
        )}
        <CursorPager next={nextCursor} href={c => link({ cursor: c })} />
      </div>
    </div>
  );
}

async function Files({ userId, query, next }: { userId: string; query: Q; next: (c?: string) => string }) {
  const { items, nextCursor } = await listAllFiles(userId, query);
  return (
    <div className={CARD}>
      {items.length === 0 ? <p className={EMPTY}>Không có file nào.</p> : (
        <ul className="divide-y divide-card-line/70">
          {items.map(f => (
            <li key={f.id} className={ROW}>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-ink">{f.name}</span>
                <span className="block truncate text-xs text-muted">
                  <Link href={`/admin/brain/${userId}/${f.project.id}?tab=files`} className="hover:text-primary">{f.project.name}</Link>
                  {f.session ? ` · phiên ${f.session}` : ''} · {fmtBytes(f.size)} · {fmtAgo(f.createdAt)}
                </span>
              </span>
              <a href={`/api/admin/brain/${userId}/${f.project.id}/files/${f.id}`} title="Tải về" aria-label={`Tải ${f.name}`}
                className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-ink/[0.06] hover:text-ink">
                <Download className="h-4 w-4" />
              </a>
              <ConfirmButton title="Xoá file" className={DELETE_ICON} done="Đã xoá file"
                confirmText={`Xoá file “${f.name}”? Không hoàn tác được.`}
                action={adminDeleteBrainFileAction.bind(null, userId, f.project.id, f.id)}>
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
