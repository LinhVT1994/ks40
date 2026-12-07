'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Camera, Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { setSpaceCoverAction } from '../actions/community';

/*
 * The cover at the top of a channel or group: its picture, or a colour picked from its slug with its icon large and faint.
 * Its owner (or an admin) changes the picture from here: upload, then it is saved at once; or take it away.
 */

export default function SpaceCover({ spaceId, image, gradient, icon, canEdit }: {
  spaceId: string; image: string | null; gradient: string; icon: string; canEdit: boolean;
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [cover, setCover] = useState(image);
  const [busy, setBusy] = useState(false);
  const [, start] = useTransition();

  const save = (url: string | null) => start(async () => {
    const r = await setSpaceCoverAction(spaceId, url);
    if (!r.ok) { toast.error(r.error); return; }
    setCover(url);
    toast.success(url ? 'Đã đổi ảnh bìa.' : 'Đã bỏ ảnh bìa.');
    router.refresh();
  });

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/feed/upload', { method: 'POST', body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Không tải được ảnh.');
      save(json.url);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className={`group/cover relative h-28 overflow-hidden sm:h-40 ${cover ? 'bg-ink/[0.05]' : `bg-gradient-to-br ${gradient}`}`}>
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={cover} alt="" className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <>
          <div aria-hidden className="absolute inset-0 opacity-40 [background-image:radial-gradient(rgb(255_255_255/0.5)_1px,transparent_1px)] [background-size:16px_16px] [mask-image:linear-gradient(to_bottom,black,transparent)]" />
          <span aria-hidden className="absolute -bottom-6 right-6 select-none text-[120px] leading-none opacity-20 blur-[1px] sm:right-10">{icon}</span>
        </>
      )}
      {canEdit && (
        <div className="absolute right-3 top-3 flex gap-1.5 opacity-90 transition sm:opacity-0 sm:group-hover/cover:opacity-100 sm:focus-within:opacity-100">
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={e => upload(e.target.files?.[0])} />
          <button type="button" onClick={() => fileRef.current?.click()} disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-full bg-black/55 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-md transition hover:bg-black/70 disabled:opacity-60">
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}{cover ? 'Đổi ảnh bìa' : 'Thêm ảnh bìa'}
          </button>
          {cover && (
            <button type="button" onClick={() => save(null)} disabled={busy} aria-label="Bỏ ảnh bìa" title="Bỏ ảnh bìa"
              className="inline-flex items-center rounded-full bg-black/55 p-1.5 text-white backdrop-blur-md transition hover:bg-rose-600"><Trash2 className="h-3.5 w-3.5" /></button>
          )}
        </div>
      )}
    </div>
  );
}
