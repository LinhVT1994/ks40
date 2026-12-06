import Link from 'next/link';
import type { Metadata } from 'next';
import { File, FileImage, FileSpreadsheet, FileText, Files, LayoutGrid, List, Search } from 'lucide-react';
import { auth } from '@/auth';
import { cn } from '@/lib/utils';
import { BRAIN_LIMITS, parseListQuery } from '@/features/brain/lib/input';
import { FILE_GROUPS, listAllFiles, listProjects, usage, type FileGroup } from '@/features/brain/server/store';
import { brainLinks, redirectToLogin } from '@/features/brain/server/base';
import { BRAIN_PAGE } from '@/features/brain/components/BrainShell';
import FileList, { FileGrid } from '@/features/brain/components/FileList';
import FileUploader from '@/features/brain/components/FileUploader';
import ProjectPicker from '@/features/brain/components/ProjectPicker';
import { fmtBytes, fmtCount } from '@/features/brain/components/format';

export const metadata: Metadata = { title: 'File' };

type Props = { searchParams: Promise<{ type?: string; project?: string; q?: string; view?: string; cursor?: string }> };

const GROUPS: { value: FileGroup | ''; label: string; icon: typeof File }[] = [
  { value: '', label: 'Tất cả', icon: Files },
  { value: 'image', label: 'Ảnh', icon: FileImage },
  { value: 'doc', label: 'Tài liệu', icon: FileText },
  { value: 'data', label: 'Dữ liệu', icon: FileSpreadsheet },
  { value: 'other', label: 'Khác', icon: File },
];

/** Every file of every project in one place, like a file manager: filter by type and project, grid or list. */
export default async function BrainFilesPage({ searchParams }: Props) {
  const [session, links] = await Promise.all([auth(), brainLinks()]);
  if (!session?.user?.id) return redirectToLogin(links.href('/files'));
  const userId = session.user.id;
  const sp = await searchParams;
  const group = (FILE_GROUPS as readonly string[]).includes(sp.type ?? '') ? (sp.type as FileGroup) : undefined;
  const view = sp.view === 'list' ? 'list' : 'grid';

  const q = parseListQuery(new URLSearchParams({ limit: '60', ...(sp.q ? { q: sp.q } : {}), ...(sp.cursor ? { cursor: sp.cursor } : {}) }));
  const pq = parseListQuery(new URLSearchParams({ limit: '200' }));
  const [projects, use] = await Promise.all([pq.ok ? listProjects(userId, pq.value) : { items: [] }, usage(userId)]);
  const project = projects.items.find(p => p.id === sp.project);
  const files = q.ok ? await listAllFiles(userId, q.value, { group, projectId: project?.id }) : null;

  /** This page's URL with some parameters changed (and the cursor dropped). */
  const url = (change: Record<string, string | undefined>) => {
    const next = { type: group, project: project?.id, q: sp.q, view: view === 'list' ? 'list' : undefined, ...change };
    const qs = new URLSearchParams(Object.entries(next).filter((e): e is [string, string] => !!e[1]));
    return `${links.href('/files')}${qs.size ? `?${qs}` : ''}`;
  };
  const items = (files?.items ?? []).map(f => ({ ...f, project: { ...f.project, href: links.href(`/${f.project.id}`) } }));
  const total = files ? Object.values(files.counts).reduce((a, b) => a + b, 0) : 0;
  const filtered = !!(group || project || sp.q);

  return (
    <div className={BRAIN_PAGE}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-zinc-900 dark:text-white">File</h1>
          <p className="mt-1 text-sm text-zinc-500 tabular-nums">
            {fmtCount(use.usage.files)} file · {fmtBytes(use.usage.fileBytes)} / {fmtBytes(use.limits.fileBytes)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <form action={links.href('/files')} className="relative">
            {group && <input type="hidden" name="type" value={group} />}
            {project && <input type="hidden" name="project" value={project.id} />}
            {view === 'list' && <input type="hidden" name="view" value="list" />}
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input name="q" defaultValue={sp.q ?? ''} placeholder="Tìm theo tên…" aria-label="Tìm file theo tên"
              className="h-9 w-56 rounded-full border border-line bg-white/70 pl-9 pr-3 text-sm dark:bg-white/5" />
          </form>
          <ProjectPicker value={project?.id ?? ''} options={projects.items.map(p => ({ id: p.id, name: p.name }))}
            hrefFor={Object.fromEntries([['', url({ project: undefined })], ...projects.items.map(p => [p.id, url({ project: p.id })])])} />
          <div className="flex rounded-full border border-line bg-white/70 p-0.5 dark:bg-white/5" role="group" aria-label="Kiểu hiển thị">
            {([['grid', LayoutGrid, 'Lưới'], ['list', List, 'Danh sách']] as const).map(([v, Icon, label]) => (
              <Link key={v} href={url({ view: v === 'list' ? 'list' : undefined })} aria-current={view === v ? 'true' : undefined} title={label} aria-label={label}
                className={cn('grid h-8 w-9 place-items-center rounded-full transition', view === v ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900' : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white')}>
                <Icon className="h-4 w-4" />
              </Link>
            ))}
          </div>
        </div>
      </div>

      <nav className="mt-6 flex gap-1.5 overflow-x-auto pb-1" aria-label="Loại file">
        {GROUPS.map(g => {
          const on = (group ?? '') === g.value;
          const n = g.value ? files?.counts[g.value] ?? 0 : total;
          return (
            <Link key={g.value || 'all'} href={url({ type: g.value || undefined })} aria-current={on ? 'true' : undefined}
              className={cn('inline-flex h-9 shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm transition',
                on ? 'border-transparent bg-primary text-white' : 'border-line bg-white/60 text-zinc-600 hover:text-zinc-900 dark:bg-white/5 dark:text-slate-300 dark:hover:text-white')}>
              <g.icon className="h-4 w-4" /> {g.label}
              <span className={cn('tabular-nums text-xs', on ? 'text-white/80' : 'text-zinc-400')}>{fmtCount(n)}</span>
            </Link>
          );
        })}
      </nav>

      <div className="mt-5">
        {project ? (
          <FileUploader projectId={project.id} maxBytes={BRAIN_LIMITS.fileBytes} perRequest={BRAIN_LIMITS.filesPerRequest} />
        ) : (
          <p className="rounded-2xl border border-dashed border-line px-4 py-3 text-sm text-zinc-500">
            Chọn một dự án ở ô <span className="font-medium text-zinc-700 dark:text-slate-200">Mọi dự án</span> để tải file lên dự án đó.
          </p>
        )}
      </div>

      <div className="mt-6">
        {items.length === 0 ? (
          <p className="py-20 text-center text-sm text-zinc-500">
            {filtered ? 'Không có file nào khớp bộ lọc.' : 'Chưa có file nào. Công cụ gửi file qua API, hoặc chọn dự án rồi kéo file vào.'}
          </p>
        ) : view === 'grid' ? <FileGrid files={items} /> : (
          <FileList files={items} sessionHref={undefined} />
        )}
      </div>

      {files?.nextCursor && (
        <div className="mt-8 text-center">
          <Link href={`${url({})}${url({}).includes('?') ? '&' : '?'}cursor=${files.nextCursor}`} className="ui-pill ui-pill-glass">Xem thêm</Link>
        </div>
      )}
    </div>
  );
}
