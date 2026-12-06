'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { UploadCloud } from 'lucide-react';
import { cn } from '@/lib/utils';
import { fmtBytes } from './format';

/**
 * Drop files here (or pick them) to store them in the project, and in a session when `session` is given.
 * Sends them to the Brain site's own upload route with a progress bar, then refreshes the page.
 */
export default function FileUploader({ projectId, session, maxBytes, perRequest }: { projectId: string; session?: string; maxBytes: number; perRequest: number }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);

  const send = (list: FileList | File[]) => {
    const files = [...list];
    if (files.length === 0 || progress !== null) return;
    const tooBig = files.find(f => f.size > maxBytes);
    if (tooBig) { toast.error(`"${tooBig.name}" lớn hơn ${fmtBytes(maxBytes)}`); return; }
    const batches: File[][] = [];
    for (let i = 0; i < files.length; i += perRequest) batches.push(files.slice(i, i + perRequest));
    const total = files.reduce((n, f) => n + f.size, 0) || 1;
    let sent = 0;

    // XMLHttpRequest, not fetch: it reports upload progress.
    const upload = (batch: File[]) => new Promise<void>((resolve, reject) => {
      const form = new FormData();
      for (const f of batch) form.append('file', f);
      if (session) form.append('session', session);
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `/api/brain-site/projects/${encodeURIComponent(projectId)}/files`);
      xhr.upload.onprogress = e => setProgress(Math.round(((sent + e.loaded) / total) * 100));
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) { sent += batch.reduce((n, f) => n + f.size, 0); resolve(); return; }
        try { reject(new Error((JSON.parse(xhr.responseText) as { message?: string }).message ?? 'Không tải lên được')); }
        catch { reject(new Error(xhr.status === 413 ? 'File quá lớn' : 'Không tải lên được')); }
      };
      xhr.onerror = () => reject(new Error('Mất kết nối, thử lại sau'));
      xhr.send(form);
    });

    setProgress(0);
    (async () => {
      try {
        for (const b of batches) await upload(b);
        toast.success(files.length === 1 ? `Đã tải lên ${files[0].name}` : `Đã tải lên ${files.length} file`);
        router.refresh();
      } catch (e) {
        toast.error((e as Error).message);
      } finally {
        setProgress(null);
        if (input.current) input.current.value = '';
      }
    })();
  };

  return (
    <div
      onDragOver={e => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={e => { e.preventDefault(); setOver(false); send(e.dataTransfer.files); }}
      className={cn('relative flex flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl border-2 border-dashed px-4 py-7 text-center transition',
        over ? 'border-primary bg-primary/5' : 'border-line bg-white/40 dark:bg-white/[0.02]')}>
      <UploadCloud className={cn('h-7 w-7', over ? 'text-primary' : 'text-zinc-400')} />
      <p className="text-sm text-zinc-600 dark:text-slate-300">
        Kéo file vào đây hoặc{' '}
        <button type="button" onClick={() => input.current?.click()} disabled={progress !== null} className="font-semibold text-primary hover:underline disabled:opacity-50">chọn file</button>
      </p>
      <p className="text-xs text-zinc-500">Tối đa {fmtBytes(maxBytes)} mỗi file · PDF, ảnh, Excel, bản vẽ… đều được</p>
      <input ref={input} type="file" multiple hidden onChange={e => e.target.files && send(e.target.files)} />
      {progress !== null && (
        <div className="absolute inset-x-0 bottom-0 h-1 bg-zinc-500/10" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Đang tải lên">
          <div className="h-full bg-primary transition-[width]" style={{ width: `${progress}%` }} />
        </div>
      )}
    </div>
  );
}
