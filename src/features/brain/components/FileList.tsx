import Link from 'next/link';
import { Download, File, FileArchive, FileCode, FileImage, FileSpreadsheet, FileText, Trash2 } from 'lucide-react';
import { deleteFileAction } from '../actions';
import ConfirmButton from './ConfirmButton';
import { fmtAgo, fmtBytes, fmtDateTime } from './format';

export type FileView = {
  id: string; name: string; mime: string; size: number; kind: string | null; note: string | null; session: string | null; createdAt: Date | string;
  /** Set on the Files page, where files come from several projects. */
  project?: { id: string; name: string; href: string };
};

const PREVIEW = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif']);

/** An icon for the file's type, read from its content type and extension. */
export function iconFor(f: Pick<FileView, 'name' | 'mime'>) {
  const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
  if (f.mime.startsWith('image/')) return FileImage;
  if (/spreadsheet|excel|csv/.test(f.mime) || ['xlsx', 'xls', 'csv'].includes(ext)) return FileSpreadsheet;
  if (/zip|compressed|tar|rar|7z/.test(f.mime) || ['zip', 'rar', '7z', 'gz'].includes(ext)) return FileArchive;
  if (/json|javascript|typescript|xml|x-python|x-sh/.test(f.mime) || ['ts', 'js', 'py', 'cs', 'json', 'xml', 'dyn'].includes(ext)) return FileCode;
  if (f.mime === 'application/pdf' || f.mime.startsWith('text/') || ['pdf', 'doc', 'docx', 'md', 'txt'].includes(ext)) return FileText;
  return File;
}

/** The project's (or a session's) files: preview, name, size, where they came from, download and delete. */
const fileHref = (projectId: string, id: string, inline = false) => `/api/brain-site/projects/${encodeURIComponent(projectId)}/files/${id}${inline ? '?inline=1' : ''}`;

type ListProps = { files: FileView[]; projectId?: string; sessionHref?: (key: string) => string };

export default function FileList({ files, projectId, sessionHref }: ListProps) {
  return (
    <ul className="ui-panel divide-y divide-line overflow-hidden">
      {files.map(f => {
        const Icon = iconFor(f);
        const pid = f.project?.id ?? projectId!;
        const href = (id: string, inline = false) => fileHref(pid, id, inline);
        return (
          <li key={f.id} className="flex items-center gap-3 px-4 py-3">
            {PREVIEW.has(f.mime) ? (
              <a href={href(f.id, true)} target="_blank" rel="noopener" className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-line bg-zinc-100 dark:bg-white/5">
                {/* eslint-disable-next-line @next/next/no-img-element -- private, cookie-authenticated bytes: no image optimizer */}
                <img src={href(f.id, true)} alt="" loading="lazy" className="h-full w-full object-cover" />
              </a>
            ) : (
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><Icon className="h-5 w-5" /></span>
            )}
            <div className="min-w-0 flex-1">
              <a href={href(f.id)} className="block truncate text-sm font-semibold text-zinc-800 hover:text-primary dark:text-white" title={f.name}>{f.name}</a>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-zinc-500 tabular-nums">
                <span>{fmtBytes(f.size)}</span>
                {f.kind && <span className="rounded bg-zinc-500/10 px-1.5 font-mono text-[10px]">{f.kind}</span>}
                {f.project && <>· <Link href={f.project.href} className="text-zinc-600 hover:text-primary hover:underline dark:text-slate-300">{f.project.name}</Link></>}
                {f.session && sessionHref && <>· <Link href={sessionHref(f.session)} className="font-mono text-primary hover:underline">{f.session}</Link></>}
                <span title={fmtDateTime(f.createdAt)}>· {fmtAgo(f.createdAt)}</span>
              </p>
              {f.note && <p className="mt-1 line-clamp-2 text-xs text-zinc-600 dark:text-slate-300">{f.note}</p>}
            </div>
            <a href={href(f.id)} className="ui-icon-button shrink-0 text-zinc-500 hover:text-primary" title="Tải về" aria-label={`Tải về ${f.name}`}>
              <Download className="h-4 w-4" />
            </a>
            <ConfirmButton title="Xoá file" confirmText={`Xoá file “${f.name}”?`} done="Đã xoá file"
              action={deleteFileAction.bind(null, pid, f.id)}
              className="ui-icon-button shrink-0 text-zinc-400 hover:text-rose-600">
              <Trash2 className="h-4 w-4" />
            </ConfirmButton>
          </li>
        );
      })}
    </ul>
  );
}

/** Files as tiles: a large preview for images, the type's icon otherwise; download and delete on hover. */
export function FileGrid({ files }: { files: (FileView & { project: NonNullable<FileView['project']> })[] }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
      {files.map(f => {
        const Icon = iconFor(f);
        const href = (inline = false) => fileHref(f.project.id, f.id, inline);
        const ext = f.name.includes('.') ? f.name.split('.').pop()!.toUpperCase().slice(0, 5) : 'FILE';
        return (
          <li key={f.id} className="group ui-panel relative flex flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-md">
            <a href={href(PREVIEW.has(f.mime))} target={PREVIEW.has(f.mime) ? '_blank' : undefined} rel="noopener"
              className="relative grid aspect-[4/3] place-items-center overflow-hidden border-b border-line bg-zinc-500/5">
              {PREVIEW.has(f.mime) ? (
                // eslint-disable-next-line @next/next/no-img-element -- private, cookie-authenticated bytes: no image optimizer
                <img src={href(true)} alt="" loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]" />
              ) : (
                <span className="flex flex-col items-center gap-2 text-primary">
                  <Icon className="h-10 w-10" strokeWidth={1.5} />
                  <span className="rounded-md bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold">{ext}</span>
                </span>
              )}
            </a>
            <div className="min-w-0 px-3 py-2.5">
              <p className="truncate text-[13px] font-semibold text-zinc-800 dark:text-white" title={f.name}>{f.name}</p>
              <p className="mt-0.5 truncate text-[11px] text-zinc-500 tabular-nums">
                {fmtBytes(f.size)} · <span title={fmtDateTime(f.createdAt)}>{fmtAgo(f.createdAt)}</span>
              </p>
              <Link href={f.project.href} className="mt-1 block truncate text-[11px] text-zinc-500 hover:text-primary" title={f.project.name}>{f.project.name}</Link>
            </div>
            <div className="absolute right-2 top-2 flex gap-1 opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100">
              <a href={href()} className="grid h-8 w-8 place-items-center rounded-lg bg-white/90 text-zinc-600 shadow-sm backdrop-blur hover:text-primary dark:bg-zinc-900/90 dark:text-slate-200"
                title="Tải về" aria-label={`Tải về ${f.name}`}>
                <Download className="h-4 w-4" />
              </a>
              <ConfirmButton title="Xoá file" confirmText={`Xoá file “${f.name}”?`} done="Đã xoá file"
                action={deleteFileAction.bind(null, f.project.id, f.id)}
                className="grid h-8 w-8 place-items-center rounded-lg bg-white/90 text-zinc-500 shadow-sm backdrop-blur hover:text-rose-600 dark:bg-zinc-900/90">
                <Trash2 className="h-4 w-4" />
              </ConfirmButton>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
