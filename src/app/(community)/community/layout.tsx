import { Suspense } from 'react';
import { auth } from '@/auth';
import { communityPulse, listSpaces } from '@/features/community/server/community';
import CommunityHeader from '@/features/community/components/CommunityHeader';
import CommunitySearch from '@/features/community/components/CommunitySearch';
import FeedSidebar from '@/features/community/components/FeedSidebar';
import SpaceChips from '@/features/community/components/SpaceChips';

/*
 * Cộng đồng inside Lenote's frame: the greeting on the feed (kept short, so the composer sits high), then its own
 * column of channels and groups (with its search) beside the page. On phones the channels are a row of chips above it.
 */
export default async function CommunityLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  const u = session?.user;
  const user = u?.id && (u as { status?: string }).status !== 'LOCKED' ? { id: u.id, role: (u as { role?: string }).role ?? null } : null;
  const [pulse, { channels, groups }] = await Promise.all([communityPulse(user?.id ?? null, user?.role ?? null), listSpaces(user)]);
  const item = (s: (typeof groups)[number]) => ({ slug: s.slug, name: s.name, icon: s.icon, posts: s._count.posts });
  const channel = (s: (typeof channels)[number]) => ({ ...item(s), id: s.id, description: s.description, followers: s._count.members, followed: s.followed });

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 pb-20 pt-2 md:px-8">
      {/* Suspense: the header and the search read the search params (the search box keeps its words). */}
      <Suspense><CommunityHeader pulse={pulse} name={u?.name} signedIn={!!user} /></Suspense>
      <div className="mb-4 space-y-3 lg:hidden">
        <Suspense><CommunitySearch className="w-full" compact /></Suspense>
        <SpaceChips channels={channels.map(channel)} groups={groups.map(item)} signedIn={!!user} />
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[232px_minmax(0,1fr)] lg:gap-8">
        <aside className="hidden lg:block">
          <div className="sticky top-24 -mx-2 max-h-[calc(100dvh-7rem)] overflow-y-auto px-2 pb-4 [scrollbar-width:none]">
            <FeedSidebar channels={channels.map(channel)} groups={groups.map(item)} signedIn={!!user}
              search={<Suspense><CommunitySearch className="w-full" compact flat /></Suspense>} />
          </div>
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
