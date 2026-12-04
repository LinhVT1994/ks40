'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AppWindow, KeyRound, Loader2, PenLine, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { createApiKeyAction, revokeApiKeyAction, type ApiKeyRow } from '../actions/keys';
import CopyCode from './CopyCode';
import { KEY_NAME_MAX } from '../lib/key-limits';

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('vi-VN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'chưa dùng');

function Row({ k, onRevoke, busy }: { k: ApiKeyRow; onRevoke: () => void; busy: boolean }) {
  const Icon = k.app ? AppWindow : KeyRound;
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <Icon className="h-4 w-4 shrink-0 text-zinc-400" />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-zinc-800 dark:text-white">
          <span className="truncate">{k.name}</span>
          {!k.app && <code className="text-[11px] font-normal text-zinc-500">{k.prefix}…</code>}
          <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${k.canWrite ? 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300' : 'bg-zinc-100 text-zinc-600 dark:bg-white/5 dark:text-slate-300'}`}>{k.canWrite ? 'Đọc & viết' : 'Chỉ đọc'}</span>
        </p>
        <p className="text-xs text-zinc-500">{k.app ? 'Kết nối' : 'Tạo'} {when(k.createdAt)} · Dùng lần cuối: {when(k.lastUsedAt)}</p>
      </div>
      <button type="button" onClick={onRevoke} disabled={busy} aria-label={k.app ? `Ngắt kết nối ${k.name}` : `Xóa khóa ${k.name}`}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 disabled:opacity-50">
        <Trash2 className="h-3.5 w-3.5" /> {k.app ? 'Ngắt' : 'Xóa'}
      </button>
    </li>
  );
}

/** Settings → MCP & API: personal keys and apps signed in with Lenote. */
export default function SettingsApiKeys({ keys, isWriter, endpoint }: { keys: ApiKeyRow[]; isWriter: boolean; endpoint: string }) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [write, setWrite] = useState(false);
  const [created, setCreated] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const apps = keys.filter(k => k.app);
  const own = keys.filter(k => !k.app);

  const create = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await createApiKeyAction({ name, canWrite: write });
      if (!res.success) { toast.error(res.error); return; }
      setCreated(res.key);
      setName('');
      setWrite(false);
      router.refresh();
    });
  };
  const revoke = (k: ApiKeyRow) => startTransition(async () => {
    const res = await revokeApiKeyAction(k.id);
    if (!res.success) { toast.error(res.error); return; }
    toast.success(k.app ? `Đã ngắt kết nối ${k.name}` : `Đã xóa khóa ${k.name}`);
    router.refresh();
  });

  return (
    <div className="space-y-10">
      <section>
        <h3 className="text-base font-bold text-zinc-800 dark:text-white">Ứng dụng đã kết nối</h3>
        <p className="mt-1 text-xs text-zinc-500">Các ứng dụng bạn đã cho phép bằng “Đăng nhập với Lenote” (Claude, Cursor…). Ngắt kết nối thì ứng dụng phải đăng nhập lại.</p>
        {apps.length === 0
          ? <p className="mt-4 rounded-xl border border-dashed border-zinc-200 dark:border-white/10 px-4 py-6 text-center text-sm text-zinc-500">Chưa có ứng dụng nào. Xem cách kết nối ở <Link href="/mcp" className="text-primary hover:underline">trang MCP</Link>.</p>
          : <ul className="mt-4 divide-y divide-zinc-100 dark:divide-white/5 rounded-xl border border-zinc-200 dark:border-white/10">{apps.map(k => <Row key={k.id} k={k} busy={isPending} onRevoke={() => revoke(k)} />)}</ul>}
      </section>

      <section>
        <h3 className="text-base font-bold text-zinc-800 dark:text-white">Khóa API</h3>
        <p className="mt-1 text-xs text-zinc-500">Dùng cho Claude Code, Cursor, VS Code khi không muốn đăng nhập qua trình duyệt. Gửi khóa trong header <code>Authorization: Bearer …</code> tới <code className="break-all">{endpoint}</code>. Giữ khóa như mật khẩu.</p>

        {created && (
          <div className="mt-4 space-y-2 rounded-xl border border-emerald-200 dark:border-emerald-500/20 bg-emerald-50/60 dark:bg-emerald-500/5 p-4">
            <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">Khóa mới. Hãy sao chép ngay: bạn sẽ không xem lại được.</p>
            <CopyCode code={created} />
            <CopyCode label="Claude Code" code={`claude mcp add --transport http lenote ${endpoint} --header "Authorization: Bearer ${created}"`} />
            <button type="button" onClick={() => setCreated(null)} className="text-xs font-semibold text-zinc-500 hover:text-zinc-800 dark:hover:text-white">Tôi đã lưu khóa</button>
          </div>
        )}

        <form onSubmit={create} className="mt-4 flex flex-wrap items-end gap-3">
          <label className="min-w-[200px] flex-1 space-y-1.5">
            <span className="text-sm font-semibold text-zinc-700 dark:text-slate-300">Tên khóa</span>
            <input id="key-name" value={name} onChange={e => setName(e.target.value)} maxLength={KEY_NAME_MAX} placeholder="Ví dụ: Claude Code trên laptop"
              className="w-full rounded-xl border border-zinc-300 dark:border-white/10 bg-zinc-50 dark:bg-black/20 px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/50 dark:text-white" />
          </label>
          {isWriter && (
            <label className="flex h-[42px] items-center gap-2 text-sm text-zinc-700 dark:text-slate-200 cursor-pointer">
              <input type="checkbox" checked={write} onChange={e => setWrite(e.target.checked)} className="h-4 w-4" />
              <PenLine className="h-4 w-4 text-primary" /> Cho phép viết bài
            </label>
          )}
          <button type="submit" disabled={isPending || !name.trim()} className="ui-button disabled:opacity-50">
            {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Tạo khóa
          </button>
        </form>

        {own.length > 0 && <ul className="mt-4 divide-y divide-zinc-100 dark:divide-white/5 rounded-xl border border-zinc-200 dark:border-white/10">{own.map(k => <Row key={k.id} k={k} busy={isPending} onRevoke={() => revoke(k)} />)}</ul>}
      </section>
    </div>
  );
}
