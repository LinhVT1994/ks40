import Link from 'next/link';
import { ClipboardList, FileText, MessagesSquare, Paperclip } from 'lucide-react';

export type SpaceTab = 'posts' | 'plan' | 'notes' | 'files';

/** ?tab= on a space's page; anything else is its posts. */
export const spaceTab = (v: string | undefined): SpaceTab => (v === 'plan' || v === 'notes' || v === 'files' ? v : 'posts');

/** A group's sections: its posts, and its workspace (Kế hoạch, Ghi chú, Tệp), with counts. Channels have none. */
export default function SpaceTabs({ base, tab, counts }: { base: string; tab: SpaceTab; counts: { posts: number; tasks: number; notes: number; files: number } }) {
  const items: { key: SpaceTab; label: string; icon: typeof FileText; n: number }[] = [
    { key: 'posts', label: 'Thảo luận', icon: MessagesSquare, n: counts.posts },
    { key: 'plan', label: 'Kế hoạch', icon: ClipboardList, n: counts.tasks },
    { key: 'notes', label: 'Ghi chú', icon: FileText, n: counts.notes },
    { key: 'files', label: 'Tệp', icon: Paperclip, n: counts.files },
  ];
  return (
    <nav aria-label="Mục của kênh" className="-mx-1 mb-5 flex gap-1 overflow-x-auto border-b border-line/70 px-1 [scrollbar-width:none]">
      {items.map(it => {
        const on = it.key === tab;
        return (
          <Link key={it.key} href={it.key === 'posts' ? base : `${base}?tab=${it.key}`} scroll={false} aria-current={on ? 'page' : undefined}
            className={`relative inline-flex shrink-0 items-center gap-2 px-3.5 pb-3 pt-1 text-[14px] font-medium transition ${on ? 'text-ink' : 'text-muted hover:text-ink'}`}>
            <it.icon className={`h-4 w-4 ${on ? 'text-primary' : ''}`} />{it.label}
            {it.n > 0 && (
              <span className={`rounded-full px-1.5 py-px text-[11px] font-semibold tabular-nums ${on ? 'bg-primary/10 text-primary' : 'bg-ink/[0.06] text-muted'}`}
                title={it.key === 'plan' ? 'Việc chưa xong' : undefined}>{it.n}</span>
            )}
            {on && <span aria-hidden className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-primary" />}
          </Link>
        );
      })}
    </nav>
  );
}
