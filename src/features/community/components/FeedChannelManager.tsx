'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Archive, ArchiveRestore, Check, Loader2, Pencil, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { FEED_LIMITS } from '../lib/limits';
import { archiveSpaceAction, createChannelAction, updateSpaceAction } from '../actions/community';

/** The admin's list of channels: add one, rename it or change its icon and description, archive or bring it back. */

type Channel = { id: string; slug: string; name: string; description: string | null; icon: string | null; archived: boolean; posts: number };
const INPUT = 'rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-800 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 dark:border-white/10 dark:bg-white/5 dark:text-white';

function ChannelForm({ initial, onSave, onCancel, pending }: {
  initial?: Channel; pending: boolean; onCancel?: () => void;
  onSave: (v: { name: string; description: string; icon: string }) => void;
}) {
  const [icon, setIcon] = useState(initial?.icon ?? '#');
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  return (
    <form onSubmit={e => { e.preventDefault(); onSave({ name, description, icon }); }} className="flex flex-wrap items-center gap-2">
      <input value={icon} onChange={e => setIcon(e.target.value)} maxLength={8} aria-label="Biểu tượng (emoji)" className={`${INPUT} w-14 text-center`} />
      <input value={name} onChange={e => setName(e.target.value)} maxLength={FEED_LIMITS.spaceName} required placeholder="Tên kênh" aria-label="Tên kênh" className={`${INPUT} w-44`} />
      <input value={description} onChange={e => setDescription(e.target.value)} maxLength={FEED_LIMITS.spaceDescription} placeholder="Mô tả ngắn" aria-label="Mô tả" className={`${INPUT} min-w-0 flex-1`} />
      <button type="submit" disabled={pending || !name.trim()} className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : initial ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}{initial ? 'Lưu' : 'Thêm kênh'}
      </button>
      {onCancel && <button type="button" onClick={onCancel} aria-label="Huỷ" className="rounded-xl p-2 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/5"><X className="h-4 w-4" /></button>}
    </form>
  );
}

export default function FeedChannelManager({ channels }: { channels: Channel[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<string | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done?: () => void) => start(async () => {
    const r = await fn();
    if (!r.ok) { toast.error(r.error ?? 'Không lưu được.'); return; }
    done?.();
    router.refresh();
  });

  return (
    <section className="overflow-hidden rounded-3xl border border-zinc-200 bg-white dark:border-white/10 dark:bg-white/[0.03]">
      <div className="border-b border-zinc-100 p-4 dark:border-white/5">
        <ChannelForm key={formKey} pending={pending} onSave={v => run(() => createChannelAction(v), () => setFormKey(k => k + 1))} />
      </div>
      <ul className="divide-y divide-zinc-100 dark:divide-white/5">
        {channels.map(c => (
          <li key={c.id} className={`px-4 py-3 ${c.archived ? 'opacity-60' : ''}`}>
            {editing === c.id ? (
              <ChannelForm initial={c} pending={pending} onCancel={() => setEditing(null)}
                onSave={v => run(() => updateSpaceAction(c.id, v), () => setEditing(null))} />
            ) : (
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-lg dark:bg-white/5">{c.icon ?? '#'}</span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-semibold text-zinc-800 dark:text-white">
                    <Link href={`/community/${c.slug}`} className="hover:text-primary">{c.name}</Link>
                    {c.archived && <span className="rounded-full bg-zinc-200 px-2 py-0.5 text-[11px] font-medium text-zinc-600 dark:bg-white/10 dark:text-zinc-300">Đã lưu trữ</span>}
                  </p>
                  <p className="truncate text-xs text-zinc-500">/community/{c.slug} · {c.posts} bài{c.description ? ` · ${c.description}` : ''}</p>
                </div>
                <button type="button" onClick={() => setEditing(c.id)} aria-label={`Sửa ${c.name}`} className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/5"><Pencil className="h-4 w-4" /></button>
                <button type="button" onClick={() => run(() => archiveSpaceAction(c.id, !c.archived))} disabled={pending}
                  aria-label={c.archived ? `Mở lại ${c.name}` : `Lưu trữ ${c.name}`} title={c.archived ? 'Mở lại' : 'Lưu trữ'}
                  className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/5">
                  {c.archived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
