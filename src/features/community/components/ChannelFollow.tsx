'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Check, Hash, Loader2, Plus, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { followChannelAction } from '../actions/community';
import { NewGroupDialog } from './FeedSidebar';

/*
 * Following channels: the sidebar lists only the channels a member follows. The picker shows every channel, most
 * followed first, with a search box, a "Theo dõi" switch each, and a way to make a new one. A
 * channel's own page has the same button. Each change refreshes the sidebar.
 */

export type ChannelItem = { id: string; slug: string; name: string; icon: string | null; description: string | null; posts: number; followers: number; followed: boolean };

/** Every channel, to follow or stop following. */
export function ChannelPicker({ channels, onClose }: { channels: ChannelItem[]; onClose: () => void }) {
  const router = useRouter();
  const [on, setOn] = useState(() => new Set(channels.filter(c => c.followed).map(c => c.id)));
  const [busy, setBusy] = useState<string | null>(null);
  const [, start] = useTransition();
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  // Most followed first (then most posts); the order stays put while one follows, so rows don't jump.
  const ranked = useMemo(() => [...channels].sort((a, b) => b.followers - a.followers || b.posts - a.posts || a.name.localeCompare(b.name, 'vi')), [channels]);
  const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').toLowerCase();
  const list = q.trim() ? ranked.filter(c => fold(`${c.name} ${c.description ?? ''}`).includes(fold(q.trim()))) : ranked;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const toggle = (c: ChannelItem) => {
    const next = !on.has(c.id);
    setBusy(c.id);
    start(async () => {
      const r = await followChannelAction(c.id, next);
      setBusy(null);
      if (!r.ok) { toast.error(r.error); return; }
      setOn(s => { const n = new Set(s); if (next) n.add(c.id); else n.delete(c.id); return n; });
      router.refresh();
    });
  };

  // Portalled to <body>: the sidebar sits in a sticky column, whose stacking context would trap the dialog.
  return createPortal(
    <div className="fixed inset-0 z-[300] flex items-end justify-center p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="channel-picker-title">
      <button type="button" aria-label="Đóng" onClick={onClose} className="absolute inset-0 bg-zinc-950/50 backdrop-blur-sm" />
      <div className="relative flex max-h-[85dvh] w-full max-w-md flex-col rounded-t-3xl border border-line bg-white shadow-2xl sm:rounded-3xl dark:bg-slate-900">
        <div className="flex items-start justify-between gap-3 p-6 pb-3">
          <div>
            <h2 id="channel-picker-title" className="text-lg font-semibold text-ink">Chọn kênh bạn thích</h2>
            <p className="mt-0.5 text-sm text-muted">Kênh bạn theo dõi hiện ở cột bên trái để vào nhanh.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Đóng" className="rounded-full p-1.5 text-muted hover:bg-ink/[0.05]"><X className="h-4 w-4" /></button>
        </div>
        <div className="px-6 pb-2">
          <div className="flex h-10 items-center gap-2 rounded-2xl bg-ink/[0.04] px-3 focus-within:ring-2 focus-within:ring-primary/25 dark:bg-white/[0.06]">
            <Search className="h-4 w-4 shrink-0 text-muted" />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder={`Tìm trong ${channels.length} kênh`} autoFocus
              className="min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-muted sm:text-[14px]" />
          </div>
        </div>
        <ul className="min-h-0 space-y-1 overflow-y-auto px-3 pb-3">
          {list.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">Không có kênh nào khớp.</li>}
          {list.map(c => {
            const following = on.has(c.id);
            return (
              <li key={c.id} className="flex items-center gap-3 rounded-2xl px-3 py-2.5 hover:bg-ink/[0.03] dark:hover:bg-white/[0.04]">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ink/[0.05] text-[17px] dark:bg-white/[0.07]">{c.icon ?? <Hash className="h-4 w-4" />}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14.5px] font-medium text-ink">{c.name}</span>
                  <span className="block truncate text-[12px] text-muted">{c.followers.toLocaleString('vi-VN')} theo dõi · {c.posts.toLocaleString('vi-VN')} bài{c.description ? ` · ${c.description}` : ''}</span>
                </span>
                <button type="button" onClick={() => toggle(c)} disabled={busy === c.id} aria-pressed={following}
                  className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition disabled:opacity-60 ${following
                    ? 'bg-primary/10 text-primary hover:bg-primary/15' : 'bg-primary text-white hover:bg-primary/90'}`}>
                  {busy === c.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : following ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                  {following ? 'Đang theo dõi' : 'Theo dõi'}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="flex items-center justify-between gap-2 border-t border-line/60 p-4">
          <button type="button" onClick={() => setCreating(true)} className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-primary transition hover:bg-primary/[0.07]">
            <Plus className="h-4 w-4" />Tạo kênh mới
          </button>
          <button type="button" onClick={onClose} className="ui-pill ui-pill-primary">Xong</button>
        </div>
      </div>
      {creating && <NewGroupDialog kind="CHANNEL" onClose={() => { setCreating(false); onClose(); }} />}
    </div>,
    document.body,
  );
}

/** A channel page's "Theo dõi" button. */
export function FollowButton({ spaceId, initial }: { spaceId: string; initial: boolean }) {
  const router = useRouter();
  const [following, setFollowing] = useState(initial);
  const [pending, start] = useTransition();
  const toggle = () => start(async () => {
    const r = await followChannelAction(spaceId, !following);
    if (!r.ok) { toast.error(r.error); return; }
    setFollowing(!following);
    router.refresh();
  });
  return (
    <button type="button" onClick={toggle} disabled={pending} aria-pressed={following}
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-semibold transition disabled:opacity-60 ${following
        ? 'bg-primary/10 text-primary ring-1 ring-primary/20 hover:bg-primary/15' : 'bg-primary text-white hover:bg-primary/90'}`}>
      {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : following ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
      {following ? 'Đang theo dõi' : 'Theo dõi kênh'}
    </button>
  );
}
