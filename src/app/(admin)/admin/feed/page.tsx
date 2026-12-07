import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { communityEnabled } from '@/features/community/lib/enabled';
import { ArrowUpRight } from 'lucide-react';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import AdminHeader from '@/features/admin/components/AdminHeader';
import FeedChannelManager from '@/features/community/components/FeedChannelManager';

/** The moment a day ago, for "posts in the last 24 hours". */
const dayAgo = () => new Date(Date.now() - 86400_000);

/** Studio → Feed: the channels (make, rename, archive) and how busy the feed is. Posts are moderated on the feed itself. */
export default async function AdminFeedPage() {
  if (!communityEnabled()) notFound();
  const session = await auth();
  if ((session?.user as { role?: string } | undefined)?.role !== 'ADMIN') redirect('/');
  const day = dayAgo();
  const [channels, groups, postsToday, aiToday, hidden] = await Promise.all([
    db.feedSpace.findMany({
      where: { kind: 'CHANNEL' }, orderBy: [{ archived: 'asc' }, { order: 'asc' }],
      select: { id: true, slug: true, name: true, description: true, icon: true, archived: true, _count: { select: { posts: true } } },
    }),
    db.feedSpace.count({ where: { kind: 'GROUP', archived: false } }),
    db.feedPost.count({ where: { createdAt: { gte: day }, event: null } }),
    db.feedPost.count({ where: { createdAt: { gte: day }, viaAi: true, event: null } }),
    db.feedPost.count({ where: { status: { not: 'VISIBLE' } } }),
  ]);
  const stats = [
    { label: 'Bài 24 giờ qua', value: postsToday },
    { label: 'Trong đó do AI đăng', value: aiToday },
    { label: 'Nhóm đang hoạt động', value: groups },
    { label: 'Bài đã ẩn', value: hidden },
  ];
  return (
    <>
      <AdminHeader breadcrumb={[{ label: 'Studio', href: '/admin/overview' }, { label: 'Feed' }]} />
      <div className="mx-auto w-full max-w-[1100px] flex-1 space-y-6 p-4 md:p-6 lg:p-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="font-display text-2xl font-bold text-zinc-800 dark:text-white">Feed</h1>
            <p className="mt-1 text-sm text-zinc-500">Kênh do admin tạo, ai cũng đọc được. Ẩn hoặc xoá bài ngay trên Feed (menu ⋯ của bài).</p>
          </div>
          <Link href="/community" className="flex w-fit items-center gap-1.5 rounded-xl border border-zinc-300 px-4 py-2 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5">
            Mở Feed <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {stats.map(s => (
            <li key={s.label} className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-white/[0.03]">
              <p className="text-2xl font-bold tabular-nums text-zinc-800 dark:text-white">{s.value}</p>
              <p className="mt-0.5 text-xs text-zinc-500">{s.label}</p>
            </li>
          ))}
        </ul>
        <FeedChannelManager channels={channels.map(c => ({ ...c, posts: c._count.posts }))} />
      </div>
    </>
  );
}
