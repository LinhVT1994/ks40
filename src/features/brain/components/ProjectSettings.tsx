'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Merge, Trash2, X } from 'lucide-react';
import { deleteProjectAction, mergeProjectAction, removeFingerprintAction, renameProjectAction } from '../actions';
import ConfirmButton from './ConfirmButton';

type Props = {
  /** The Brain home on this host ("/" on brain.lenote.dev, "/brain" elsewhere), where deleting goes. */
  home: string;
  project: { id: string; name: string; status: string | null; fingerprints: string[] };
  others: { id: string; name: string }[];
};

const input = 'h-10 w-full rounded-xl border border-line bg-white/70 dark:bg-white/5 px-3 text-sm text-zinc-800 dark:text-white outline-none focus:ring-2 focus:ring-primary/30';

/** Rename, status, fingerprints, merge and delete for one project. */
export default function ProjectSettings({ home, project, others }: Props) {
  const router = useRouter();
  const [name, setName] = useState(project.name);
  const [status, setStatus] = useState(project.status ?? '');
  const [from, setFrom] = useState('');
  const [pending, start] = useTransition();

  const save = () => start(async () => {
    const res = await renameProjectAction(project.id, name, status);
    if (!res.success) { toast.error(res.error); return; }
    toast.success('Đã lưu');
    router.refresh();
  });

  const merge = () => {
    const other = others.find(o => o.id === from);
    if (!other) return;
    if (!confirm(`Gộp “${other.name}” vào “${project.name}”? Mọi phiên chat, dữ liệu, nhật ký và dấu vân tay của “${other.name}” sẽ chuyển sang đây, rồi “${other.name}” bị xoá.`)) return;
    start(async () => {
      const res = await mergeProjectAction(project.id, other.id);
      if (!res.success) { toast.error(res.error); return; }
      toast.success('Đã gộp dự án');
      setFrom('');
      router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      <section className="ui-panel p-5 space-y-4">
        <h2 className="text-base font-semibold text-zinc-800 dark:text-white">Thông tin</h2>
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
          <label className="space-y-1.5">
            <span className="text-xs font-medium text-zinc-500">Tên dự án</span>
            <input className={input} value={name} maxLength={120} onChange={e => setName(e.target.value)} />
          </label>
          <label className="space-y-1.5">
            <span className="text-xs font-medium text-zinc-500">Trạng thái</span>
            <input className={input} value={status} maxLength={40} placeholder="vd. in_progress" onChange={e => setStatus(e.target.value)} />
          </label>
        </div>
        <button type="button" onClick={save} disabled={pending || !name.trim()} className="ui-pill ui-pill-primary disabled:opacity-50">Lưu</button>
      </section>

      <section className="ui-panel p-5 space-y-3">
        <div>
          <h2 className="text-base font-semibold text-zinc-800 dark:text-white">Dấu vân tay</h2>
          <p className="mt-1 text-sm text-zinc-500">Ứng dụng nhận ra dự án này nhờ các giá trị dưới đây. Xoá giá trị nào bị nhận sai để lần sau nó không trỏ về đây.</p>
        </div>
        {project.fingerprints.length === 0
          ? <p className="text-sm text-zinc-500">Chưa có dấu vân tay nào.</p>
          : (
            <ul className="divide-y divide-line rounded-xl border border-line">
              {project.fingerprints.map(f => (
                <li key={f} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <code className="min-w-0 truncate text-[12.5px] text-zinc-700 dark:text-slate-300" title={f}>{f}</code>
                  <ConfirmButton title="Xoá dấu vân tay" confirmText={`Xoá dấu vân tay “${f}”?`} done="Đã xoá"
                    action={() => removeFingerprintAction(project.id, f)}
                    className="ui-icon-button shrink-0 text-zinc-400 hover:text-rose-600">
                    <X className="h-4 w-4" />
                  </ConfirmButton>
                </li>
              ))}
            </ul>
          )}
      </section>

      {others.length > 0 && (
        <section className="ui-panel p-5 space-y-3">
          <div>
            <h2 className="text-base font-semibold text-zinc-800 dark:text-white">Gộp dự án</h2>
            <p className="mt-1 text-sm text-zinc-500">Khi một dự án bị tách làm hai, ví dụ file đổi tên trước khi kịp nhận ra, chọn dự án kia để chuyển hết về đây.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select className={`${input} sm:w-80`} value={from} onChange={e => setFrom(e.target.value)}>
              <option value="">Chọn dự án để gộp vào đây…</option>
              {others.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
            <button type="button" onClick={merge} disabled={pending || !from} className="ui-pill ui-pill-glass disabled:opacity-50">
              <Merge className="h-4 w-4" /> Gộp
            </button>
          </div>
        </section>
      )}

      <section className="ui-panel p-5 space-y-3 border-rose-500/20">
        <div>
          <h2 className="text-base font-semibold text-rose-600">Xoá dự án</h2>
          <p className="mt-1 text-sm text-zinc-500">Xoá vĩnh viễn dự án cùng mọi phiên chat, dữ liệu, nhật ký và dấu vân tay. Không hoàn tác được.</p>
        </div>
        <ConfirmButton confirmText={`Xoá vĩnh viễn “${project.name}” và toàn bộ dữ liệu của nó?`} done="Đã xoá dự án" after={home}
          action={() => deleteProjectAction(project.id)}
          className="ui-pill bg-rose-600 text-white hover:bg-rose-700">
          <Trash2 className="h-4 w-4" /> Xoá dự án
        </ConfirmButton>
      </section>
    </div>
  );
}
