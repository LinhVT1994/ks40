'use client';

import { useRef, useState, useTransition } from 'react';
import { Download, File, FileArchive, FileImage, FileSpreadsheet, FileText, Loader2, Paperclip, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import type { WsFile } from '../server/files';
import { deleteFileAction } from '../actions/workspace';
import { FILE_LIMITS, extOf, fileProblem, formatBytes } from '../lib/files';
import { timeAgo } from './FeedPostCard';
import { CARD } from '../lib/ui';

/*
 * Tab "Tệp" of a group: members drop files here (drawings, specs, spreadsheets) and download them. Files stay
 * private to the group: each link (/api/feed/files/<id>) checks the reader is in it. The uploader or the group's
 * owner deletes.
 */

const ICONS: [RegExp, typeof File][] = [
  [/^(png|jpe?g|gif|webp)$/, FileImage],
  [/^(xlsx?|csv)$/, FileSpreadsheet],
  [/^(zip|rar|7z)$/, FileArchive],
  [/^(pdf|docx?|pptx?|txt|md)$/, FileText],
];
const iconOf = (name: string) => ICONS.find(([re]) => re.test(extOf(name)))?.[1] ?? File;

type Uploading = { key: string; name: string; size: number };

export default function FilesPanel({ space, initial, meId, canManage }: { space: string; initial: WsFile[]; meId: string | null; canManage: boolean }) {
  const [files, setFiles] = useState(initial);
  const [uploading, setUploading] = useState<Uploading[]>([]);
  const [over, setOver] = useState(false);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const used = files.reduce((n, f) => n + f.size, 0);

  const upload = async (list: FileList | File[]) => {
    for (const file of Array.from(list)) {
      const problem = fileProblem(file.name, file.size);
      if (problem) { toast.error(`${file.name}: ${problem}`); continue; }
      const key = `${file.name}-${file.size}-${Math.random()}`;
      setUploading(u => [...u, { key, name: file.name, size: file.size }]);
      try {
        const body = new FormData();
        body.set('space', space);
        body.set('file', file);
        const res = await fetch('/api/feed/files', { method: 'POST', body });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.file) toast.error(`${file.name}: ${data.error ?? 'Không tải lên được.'}`);
        else setFiles(fs => [data.file as WsFile, ...fs]);
      } catch {
        toast.error(`${file.name}: mất kết nối khi tải lên.`);
      } finally {
        setUploading(u => u.filter(x => x.key !== key));
      }
    }
  };

  const remove = (f: WsFile) => {
    if (!window.confirm(`Xoá tệp "${f.name}"? Không khôi phục được.`)) return;
    start(async () => {
      const r = await deleteFileAction(f.id);
      if (!r.ok) { toast.error(r.error); return; }
      setFiles(fs => fs.filter(x => x.id !== f.id));
      toast.success('Đã xoá tệp.');
    });
  };

  return (
    <div className="space-y-4">
      {/* Drop files here, or pick them. */}
      <div
        onDragOver={e => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={e => { e.preventDefault(); setOver(false); if (e.dataTransfer.files.length) void upload(e.dataTransfer.files); }}
        className={`${CARD} flex flex-col items-center gap-3 border-2 border-dashed px-6 py-8 text-center transition sm:flex-row sm:text-left ${over ? 'border-primary/60 bg-primary/[0.04]' : 'border-transparent'}`}>
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Upload className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-ink">Kéo thả tệp vào đây</p>
          <p className="mt-0.5 text-[13px] text-muted">
            Bản vẽ, hồ sơ, bảng tính… tối đa {formatBytes(FILE_LIMITS.maxBytes)} mỗi tệp. Chỉ thành viên nhóm thấy và tải được.
          </p>
        </div>
        <input ref={input} type="file" multiple hidden onChange={e => { if (e.target.files?.length) void upload(e.target.files); e.target.value = ''; }} />
        <button type="button" onClick={() => input.current?.click()} className="ui-pill ui-pill-primary inline-flex shrink-0 items-center gap-2">
          <Paperclip className="h-4 w-4" />Chọn tệp
        </button>
      </div>

      <div className={`${CARD} overflow-hidden`}>
        <div className="flex items-center justify-between border-b border-line/70 px-5 py-3 text-[13px] text-muted">
          <span><b className="font-semibold text-ink">{files.length}</b> tệp</span>
          <span className="tabular-nums">{formatBytes(used)} / {formatBytes(FILE_LIMITS.spaceBytes)}</span>
        </div>
        {uploading.length === 0 && files.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <Paperclip className="mx-auto h-10 w-10 text-muted/60" />
            <p className="mt-3 font-semibold text-ink">Nhóm chưa có tệp nào</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-muted">Chia sẻ bản vẽ, tiêu chuẩn, biên bản để cả nhóm dùng chung.</p>
          </div>
        ) : (
          <ul className="divide-y divide-line/60">
            {uploading.map(u => (
              <li key={u.key} className="flex items-center gap-3 px-5 py-3 opacity-70">
                <Loader2 className="h-5 w-5 shrink-0 animate-spin text-primary" />
                <span className="min-w-0 flex-1 truncate text-[14px] text-ink">{u.name}</span>
                <span className="text-[12px] tabular-nums text-muted">Đang tải lên · {formatBytes(u.size)}</span>
              </li>
            ))}
            {files.map(f => {
              const Icon = iconOf(f.name);
              const canDelete = canManage || f.uploadedBy?.id === meId;
              return (
                <li key={f.id} className="group flex items-center gap-3 px-5 py-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ink/[0.04] text-muted dark:bg-white/[0.06]"><Icon className="h-5 w-5" /></span>
                  <div className="min-w-0 flex-1">
                    <a href={`/api/feed/files/${f.id}`} className="block truncate text-[14px] font-medium text-ink hover:text-primary" title={f.name}>{f.name}</a>
                    <p className="truncate text-[12px] text-muted" suppressHydrationWarning>
                      {formatBytes(f.size)} · {f.uploadedBy?.name ?? 'Thành viên'} · {timeAgo(f.createdAt)}
                    </p>
                  </div>
                  <a href={`/api/feed/files/${f.id}`} title="Tải về" aria-label={`Tải ${f.name}`} className="rounded-full p-2 text-muted transition hover:bg-ink/[0.05] hover:text-primary">
                    <Download className="h-4 w-4" />
                  </a>
                  {canDelete && (
                    <button type="button" disabled={pending} onClick={() => remove(f)} title="Xoá" aria-label={`Xoá ${f.name}`}
                      className="rounded-full p-2 text-muted transition hover:bg-rose-500/10 hover:text-rose-600 disabled:opacity-50">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
