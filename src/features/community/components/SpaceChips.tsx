'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Hash, MessagesSquare, Plus, UserRound, Users } from 'lucide-react';
import { useCommunityLinks } from './CommunityHost';
import { NewGroupDialog } from './FeedSidebar';
import { ChannelPicker, type ChannelItem } from './ChannelFollow';

type Item = { slug: string; name: string; icon: string | null };

/** Phones: Hỏi đáp, my posts, my groups and the channels I follow as one row of chips that scrolls sideways. */
export default function SpaceChips({ channels, groups, signedIn }: { channels: ChannelItem[]; groups: Item[]; signedIn: boolean }) {
  const pathname = usePathname();
  const { c } = useCommunityLinks();
  const [creating, setCreating] = useState(false);
  const [picking, setPicking] = useState(false);
  const shown = signedIn ? channels.filter(s => s.followed) : channels;
  const chip = (key: string, path: string, icon: React.ReactNode, label: string) => {
    const href = c(path);
    const on = pathname === href;
    return (
      <Link key={key} href={href} aria-current={on ? 'page' : undefined}
        className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13.5px] font-medium ring-1 transition ${on
          ? 'bg-primary text-white ring-primary' : 'bg-white/80 text-ink/80 ring-line/70 dark:bg-white/[0.05]'}`}>
        <span className="text-[14px] leading-none">{icon}</span>{label}
      </Link>
    );
  };
  return (
    <nav aria-label="Kênh và nhóm" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
      {chip('all', '/community', <MessagesSquare className="h-3.5 w-3.5" />, 'Hỏi đáp')}
      {signedIn && chip('me', '/community/me', <UserRound className="h-3.5 w-3.5" />, 'Của tôi')}
      {groups.map(s => chip(s.slug, `/community/${s.slug}`, s.icon ?? <Users className="h-3.5 w-3.5" />, s.name))}
      {shown.map(s => chip(s.slug, `/community/${s.slug}`, s.icon ?? <Hash className="h-3.5 w-3.5" />, s.name))}
      {signedIn && (
        <button type="button" onClick={() => setPicking(true)}
          className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full px-3.5 text-[13.5px] font-medium text-muted ring-1 ring-dashed ring-line">
          <Plus className="h-3.5 w-3.5" />Kênh
        </button>
      )}
      {signedIn && (
        <button type="button" onClick={() => setCreating(true)}
          className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full px-3.5 text-[13.5px] font-medium text-muted ring-1 ring-dashed ring-line">
          <Plus className="h-3.5 w-3.5" />Nhóm
        </button>
      )}
      {creating && <NewGroupDialog onClose={() => setCreating(false)} />}
      {picking && <ChannelPicker channels={channels} onClose={() => setPicking(false)} />}
    </nav>
  );
}
