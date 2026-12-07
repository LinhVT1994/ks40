import { auth } from '@/auth';
import { communityPulse, openQuestions, topHelpers, trendingTags } from '@/features/community/server/community';
import TrendingRail from '@/features/community/components/TrendingRail';
import { communityLinks } from '@/features/community/server/host';

/**
 * Cộng đồng's frame: the posts, and on the right the questions waiting for help, who solved most, the topics and how to
 * bring one's AI in (on phones the channels are in the bottom bar's sheet).
 */
export default async function FeedLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  const user = session?.user?.id ? { id: session.user.id, role: (session.user as { role?: string }).role } : null;
  const links = await communityLinks();
  const [questions, helpers, pulse, tags] = await Promise.all([
    openQuestions(user), topHelpers(user?.id ?? null, user?.role ?? null),
    communityPulse(user?.id ?? null, user?.role ?? null), trendingTags(user?.id ?? null, user?.role ?? null),
  ]);
  return (
    <div className="grid grid-cols-1 gap-6 lg:gap-8 xl:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0">
        {children}
      </div>
      <aside className="hidden xl:block">
        <div className="sticky top-24 max-h-[calc(100dvh-7rem)] overflow-y-auto pb-4 [scrollbar-width:none]">
          <TrendingRail questions={questions} helpers={helpers} pulse={pulse} tags={tags} c={links.c} m={links.m} />
        </div>
      </aside>
    </div>
  );
}
