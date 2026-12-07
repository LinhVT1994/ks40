'use client';

import { useEffect, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Bot, ChevronDown, Hash, Loader2, MessagesSquare, Plus, Search, SlidersHorizontal, UserRound, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { FEED_LIMITS } from '../lib/limits';
import { createChannelAction, createGroupAction } from '../actions/community';
import { CARD } from '../lib/ui';
import { useCommunityLinks } from './CommunityHost';
import { ChannelPicker, type ChannelItem } from './ChannelFollow';

/**
 * Cộng đồng's left column: Hỏi đáp (every post) and the member's own posts, then their groups (where a team works with
 * its AI), the channels they follow, and a way to bring their AI in.
 */

type Item = { slug: string; name: string; icon: string | null; posts: number };

/** Followed channels, and groups, listed before "Xem thêm". */
const CHANNELS_SHOWN = 8;
const GROUPS_SHOWN = 6;
/** Past this many groups, unfolding them also shows a box to find one by name. */
const GROUPS_FILTER = 10;

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').toLowerCase();

const ICONS = ['👥', '💡', '🚀', '📚', '🧠', '🏗️', '💼', '🎯', '☕', '🔥'];

/** Makes a private group (by invite link) or, with kind CHANNEL, a public channel anyone can read and post to. */
export function NewGroupDialog({ onClose, kind = 'GROUP' }: { onClose: () => void; kind?: 'GROUP' | 'CHANNEL' }) {
  const isChannel = kind === 'CHANNEL';
  const router = useRouter();
  const { c } = useCommunityLinks();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState(isChannel ? '💡' : ICONS[0]);
  const [pending, start] = useTransition();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const submit = () => start(async () => {
    const r = await (isChannel ? createChannelAction : createGroupAction)({ name, description, icon });
    if (!r.ok) { toast.error(r.error); return; }
    toast.success(isChannel ? 'Đã tạo kênh. Mọi người tìm thấy nó trong "Chọn kênh".' : 'Đã tạo nhóm. Gửi link mời cho bạn bè nhé!');
    onClose();
    router.push(c(`/community/${r.slug}`));
  });

  // Portalled to <body>: the sidebar sits in a sticky column, whose stacking context would trap the dialog under the feed.
  return createPortal(
    <div className="fixed inset-0 z-[300] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="new-group-title">
      <button type="button" aria-label="Đóng" onClick={onClose} className="absolute inset-0 bg-zinc-950/50 backdrop-blur-sm" />
      <form onSubmit={e => { e.preventDefault(); submit(); }}
        className="relative w-full max-w-md rounded-3xl border border-line bg-white p-6 shadow-2xl dark:bg-slate-900">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="new-group-title" className="text-lg font-semibold text-ink">{isChannel ? 'Tạo kênh công khai' : 'Tạo nhóm'}</h2>
            <p className="mt-0.5 text-sm text-muted">{isChannel
              ? 'Kênh công khai: ai cũng đọc, theo dõi và đăng được. Đặt theo một chủ đề.'
              : 'Nhóm riêng: chỉ người có link mời mới vào đọc và đăng được.'}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Đóng" className="rounded-full p-1.5 text-muted hover:bg-ink/[0.05]"><X className="h-4 w-4" /></button>
        </div>
        <div className="mt-5 space-y-4">
          <div>
            <span className="mb-1.5 block text-sm font-medium text-ink">Biểu tượng</span>
            <div className="flex flex-wrap gap-1.5">
              {ICONS.map(i => (
                <button key={i} type="button" onClick={() => setIcon(i)} aria-pressed={icon === i}
                  className={`flex h-9 w-9 items-center justify-center rounded-xl text-lg transition ${icon === i ? 'bg-primary/15 ring-2 ring-primary' : 'bg-ink/[0.04] hover:bg-ink/[0.08] dark:bg-white/[0.06]'}`}>{i}</button>
              ))}
            </div>
          </div>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-ink">{isChannel ? 'Tên kênh' : 'Tên nhóm'}</span>
            <input value={name} onChange={e => setName(e.target.value)} maxLength={FEED_LIMITS.spaceName} required autoFocus placeholder={isChannel ? 'Ví dụ: Dynamo & tự động hoá' : 'Ví dụ: Team BIM dự án A'}
              className="block w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-[15px] text-ink outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 dark:bg-white/5" />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-ink">Mô tả <span className="font-normal text-muted">(không bắt buộc)</span></span>
            <textarea value={description} onChange={e => setDescription(e.target.value)} maxLength={FEED_LIMITS.spaceDescription} rows={2} placeholder={isChannel ? 'Kênh này nói về gì' : 'Nhóm này để làm gì'}
              className="block w-full resize-none rounded-xl border border-line bg-white px-3.5 py-2.5 text-[15px] text-ink outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 dark:bg-white/5" />
          </label>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="ui-pill ui-pill-glass">Huỷ</button>
          <button type="submit" disabled={pending || !name.trim()} className="ui-pill ui-pill-primary inline-flex items-center gap-2 disabled:opacity-50">
            {pending && <Loader2 className="h-4 w-4 animate-spin" />}{isChannel ? 'Tạo kênh' : 'Tạo nhóm'}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

export default function FeedSidebar({ channels, groups, signedIn, search }: { channels: ChannelItem[]; groups: Item[]; signedIn: boolean; search?: React.ReactNode }) {
  const pathname = usePathname();
  const links = useCommunityLinks();
  const [creating, setCreating] = useState(false);
  const [picking, setPicking] = useState(false);
  // Signed in: only the channels one follows (all of them, to someone signed out).
  const followed = signedIn ? channels.filter(c => c.followed) : channels;
  // A long list folds after a few, keeping the one open in view.
  const [all, setAll] = useState(false);
  const shown = all || followed.length <= CHANNELS_SHOWN ? followed
    : followed.filter((c, i) => i < CHANNELS_SHOWN || pathname === links.c(`/community/${c.slug}`));
  // Groups: the most active first (listSpaces); a long list folds, and unfolded can be filtered by name.
  const [allGroups, setAllGroups] = useState(false);
  const [groupQ, setGroupQ] = useState('');
  const groupsShown = allGroups || groups.length <= GROUPS_SHOWN
    ? groups.filter(g => !groupQ.trim() || fold(g.name).includes(fold(groupQ.trim())))
    : groups.filter((g, i) => i < GROUPS_SHOWN || pathname === links.c(`/community/${g.slug}`));
  const row = (key: string, path: string, icon: React.ReactNode, label: string, posts?: number) => {
    const href = links.c(path);
    const on = pathname === href;
    return (
      <Link key={key} href={href} aria-current={on ? 'page' : undefined}
        className={`group flex h-10 items-center gap-2.5 rounded-2xl px-2 text-[14px] transition ${on
          ? 'bg-primary/[0.08] font-semibold text-primary' : 'font-medium text-ink/75 hover:bg-ink/[0.04] hover:text-ink dark:hover:bg-white/[0.05]'}`}>
        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-[15px] leading-none transition ${on
          ? 'bg-primary text-white shadow-[0_6px_14px_-6px] shadow-primary/60' : 'bg-ink/[0.05] text-ink/60 group-hover:bg-white group-hover:shadow-sm dark:bg-white/[0.07]'}`}>{icon}</span>
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {!!posts && <span className={`text-[11px] tabular-nums ${on ? 'text-primary/70' : 'text-muted/80'}`}>{posts}</span>}
      </Link>
    );
  };
  const heading = (label: string, action?: React.ReactNode) => (
    <div className="flex h-8 items-center justify-between px-2">
      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted/80">{label}</p>{action}
    </div>
  );

  return (
    <nav aria-label="Kênh và nhóm" className={`${CARD} p-2.5`}>
      {search && <div className="mb-2">{search}</div>}
      {row('all', '/community', <MessagesSquare className="h-4 w-4" />, 'Hỏi đáp')}
      {signedIn && row('me', '/community/me', <UserRound className="h-4 w-4" />, 'Của tôi')}

      <div className="mt-2 border-t border-line/60 pt-2">
        {heading('Nhóm làm việc', signedIn && (
          <button type="button" onClick={() => setCreating(true)} aria-label="Tạo nhóm" title="Tạo nhóm"
            className="-mr-1 rounded-lg p-1 text-muted transition hover:bg-ink/[0.06] hover:text-primary"><Plus className="h-3.5 w-3.5" /></button>
        ))}
        {allGroups && groups.length > GROUPS_FILTER && (
          <div className="mb-1 flex h-9 items-center gap-2 rounded-xl bg-ink/[0.04] px-2.5 focus-within:ring-2 focus-within:ring-primary/25 dark:bg-white/[0.06]">
            <Search className="h-3.5 w-3.5 shrink-0 text-muted" />
            <input value={groupQ} onChange={e => setGroupQ(e.target.value)} placeholder={`Tìm trong ${groups.length} nhóm`} aria-label="Tìm nhóm"
              className="min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-muted lg:text-[13px]" />
          </div>
        )}
        {groupsShown.map(g => row(g.slug, `/community/${g.slug}`, g.icon ?? <Users className="h-4 w-4" />, g.name, g.posts))}
        {allGroups && groupQ.trim() && groupsShown.length === 0 && <p className="px-2 py-1.5 text-[13px] text-muted">Không có nhóm nào khớp.</p>}
        {groups.length > GROUPS_SHOWN && (
          <button type="button" onClick={() => { setAllGroups(a => !a); setGroupQ(''); }}
            className="flex h-8 w-full items-center gap-2.5 rounded-2xl px-2 text-left text-[13px] font-medium text-muted transition hover:text-primary">
            <span className="flex w-7 justify-center"><ChevronDown className={`h-4 w-4 transition ${allGroups ? 'rotate-180' : ''}`} /></span>
            {allGroups ? 'Thu gọn' : `Xem thêm ${groups.length - groupsShown.length} nhóm`}
          </button>
        )}
        {signedIn ? (
          groups.length === 0 && (
            <button type="button" onClick={() => setCreating(true)}
              className="flex h-10 w-full items-center gap-2.5 rounded-2xl px-2 text-left text-[13.5px] font-medium text-muted transition hover:bg-primary/[0.05] hover:text-primary">
              <span className="flex h-7 w-7 items-center justify-center rounded-xl border border-dashed border-line"><Plus className="h-3.5 w-3.5" /></span>Tạo nhóm cho team
            </button>
          )
        ) : (
          <p className="px-2 pb-1.5 pt-0.5 text-[13px] leading-snug text-muted">
            <Link href={`/login?callbackUrl=${encodeURIComponent(pathname)}`} className="font-medium text-primary hover:underline">Đăng nhập</Link> để tạo hoặc vào nhóm.
          </p>
        )}
      </div>

      <div className="mt-2 border-t border-line/60 pt-2">
        {heading('Kênh chủ đề', signedIn && (
          <button type="button" onClick={() => setPicking(true)} aria-label="Chọn kênh" title="Chọn kênh"
            className="-mr-1 rounded-lg p-1 text-muted transition hover:bg-ink/[0.06] hover:text-primary"><SlidersHorizontal className="h-3.5 w-3.5" /></button>
        ))}
        {shown.map(c => row(c.slug, `/community/${c.slug}`, c.icon ?? <Hash className="h-4 w-4" />, c.name, c.posts))}
        {followed.length > CHANNELS_SHOWN && (
          <button type="button" onClick={() => setAll(a => !a)}
            className="flex h-8 w-full items-center gap-2.5 rounded-2xl px-2 text-left text-[13px] font-medium text-muted transition hover:text-primary">
            <span className="flex w-7 justify-center"><ChevronDown className={`h-4 w-4 transition ${all ? 'rotate-180' : ''}`} /></span>
            {all ? 'Thu gọn' : `Xem thêm ${followed.length - shown.length} kênh`}
          </button>
        )}
        {signedIn && followed.length === 0 && (
          <button type="button" onClick={() => setPicking(true)}
            className="flex h-10 w-full items-center gap-2.5 rounded-2xl px-2 text-left text-[13.5px] font-medium text-muted transition hover:bg-primary/[0.05] hover:text-primary">
            <span className="flex h-7 w-7 items-center justify-center rounded-xl border border-dashed border-line"><Plus className="h-3.5 w-3.5" /></span>Chọn kênh bạn thích
          </button>
        )}
      </div>

      {/* What sets Cộng đồng apart: a member's AI asks, answers and takes on the group's tasks for them. */}
      <Link href={links.m('/mcp')} className="group mt-2.5 flex items-center gap-2.5 rounded-2xl bg-gradient-to-br from-violet-500/[0.09] to-primary/[0.07] p-2.5 transition hover:from-violet-500/[0.14] hover:to-primary/[0.11]">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-violet-600 shadow-sm dark:bg-white/10 dark:text-violet-300"><Bot className="h-4 w-4" /></span>
        <span className="min-w-0 text-[12.5px] leading-snug text-ink/75">
          <span className="block font-semibold text-ink">Làm việc cùng AI</span>Kết nối Claude, ChatGPT…
        </span>
      </Link>

      {creating && <NewGroupDialog onClose={() => setCreating(false)} />}
      {picking && <ChannelPicker channels={channels} onClose={() => setPicking(false)} />}
    </nav>
  );
}
