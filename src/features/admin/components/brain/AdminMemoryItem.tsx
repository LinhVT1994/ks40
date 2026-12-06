'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Pencil, Pin, Trash2 } from 'lucide-react';
import ConfirmButton from '@/features/brain/components/ConfirmButton';
import { fmtAgo } from '@/features/brain/components/format';
import { adminDeleteBrainMemoryAction, adminUpdateBrainMemoryAction } from '@/features/admin/actions/brain';
import { Chip, RowAction } from '../AdminBits';

export type AdminMemory = {
  id: string; title: string; content: string; kind: string | null; tags: string[]; pinned: boolean; source: string | null;
  project: { id: string; name: string } | null; unreviewed: boolean; supersededBy: { id: string; title: string } | null;
  updatedAt: Date | string;
};

const FIELD = 'w-full rounded-xl border border-card-line bg-panel px-3 py-2 text-sm text-ink outline-none focus:border-primary';

/** One memory in Studio → Brain: read it, edit it in place, or delete it. Both changes are logged. */
export default function AdminMemoryItem({ userId, m }: { userId: string; m: AdminMemory }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  const [form, setForm] = useState({ title: m.title, content: m.content, kind: m.kind ?? '', tags: m.tags.join(', '), pinned: m.pinned });

  if (editing) {
    return (
      <form className="space-y-2 px-5 py-4" onSubmit={e => {
        e.preventDefault();
        start(async () => {
          const res = await adminUpdateBrainMemoryAction(userId, m.id, form);
          if (!res.success) { toast.error(res.error); return; }
          toast.success('Đã lưu memory');
          setEditing(false);
          router.refresh();
        });
      }}>
        <input className={FIELD} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} aria-label="Tiêu đề" required maxLength={200} />
        <textarea className={`${FIELD} min-h-40 font-mono text-[13px]`} value={form.content} onChange={e => setForm({ ...form, content: e.target.value })} aria-label="Nội dung" required maxLength={8000} />
        <div className="flex flex-wrap items-center gap-2">
          <input className={`${FIELD} w-40`} value={form.kind} onChange={e => setForm({ ...form, kind: e.target.value })} placeholder="Loại" aria-label="Loại" maxLength={40} />
          <input className={`${FIELD} min-w-0 flex-1`} value={form.tags} onChange={e => setForm({ ...form, tags: e.target.value })} placeholder="Thẻ, cách nhau bằng dấu phẩy" aria-label="Thẻ" />
          <label className="flex items-center gap-1.5 text-sm text-ink">
            <input type="checkbox" checked={form.pinned} onChange={e => setForm({ ...form, pinned: e.target.checked })} /> Ghim
          </label>
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className="rounded-full px-4 py-1.5 text-sm text-muted hover:bg-ink/[0.06]" onClick={() => setEditing(false)}>Huỷ</button>
          <button type="submit" disabled={pending} className="rounded-full bg-primary px-4 py-1.5 text-sm font-medium text-white disabled:opacity-50">Lưu</button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex items-start gap-3 px-5 py-4">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          {m.pinned && <Pin className="h-3.5 w-3.5 text-primary" aria-label="Đã ghim" />}
          <h3 className="text-sm font-semibold text-ink">{m.title}</h3>
          <Chip tone={m.project ? 'blue' : 'violet'}>{m.project ? m.project.name : 'Dùng chung'}</Chip>
          {m.kind && <Chip>{m.kind}</Chip>}
          {m.unreviewed && <Chip tone="amber">Chưa duyệt</Chip>}
          {m.supersededBy && <Chip tone="gray">Đã thay bằng “{m.supersededBy.title}”</Chip>}
        </div>
        <details className="group mt-1">
          <summary className="cursor-pointer list-none text-[13px] text-muted">
            <span className="line-clamp-2 group-open:hidden whitespace-pre-line">{m.content}</span>
            <span className="hidden text-xs text-primary group-open:inline">Thu gọn</span>
          </summary>
          <pre className="mt-1 whitespace-pre-wrap break-words font-sans text-[13px] text-ink">{m.content}</pre>
        </details>
        <p className="mt-1 text-xs text-muted">
          {m.tags.length > 0 && <>#{m.tags.join(' #')} · </>}
          {m.source ? `từ ${m.source} · ` : ''}sửa {fmtAgo(m.updatedAt)}
        </p>
      </div>
      <div className="flex shrink-0 items-center">
        <RowAction label="Sửa memory" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" /></RowAction>
        <ConfirmButton title="Xoá memory" confirmText={`Xoá memory “${m.title}” của người dùng này? Không hoàn tác được.`}
          action={() => adminDeleteBrainMemoryAction(userId, m.id)} done="Đã xoá memory"
          className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-rose-500/10 hover:text-rose-500">
          <Trash2 className="h-4 w-4" />
        </ConfirmButton>
      </div>
    </div>
  );
}
