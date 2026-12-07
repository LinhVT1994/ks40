import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowUpRight, Bot, Heart, MessageCircle, PenLine } from 'lucide-react';
import Avatar from '@/components/shared/Avatar';
import { listPosts, myFeedStats } from '@/features/community/server/community';
import { feedViewer } from '@/features/community/server/page-data';
import { communityLinks } from '@/features/community/server/host';
import FeedList from '@/features/community/components/FeedList';
import { db } from '@/lib/db';

export const metadata: Metadata = { title: 'Câu hỏi và bài của tôi trên Cộng đồng', robots: { index: false, follow: false } };

/** The member's own page in the community: who they are here, what their posts drew, and every post they wrote. */
export default async function MyFeedPage() {
  const [v, links] = await Promise.all([feedViewer(), communityLinks()]);
  if (!v.user) redirect(links.login('/community/me'));
  const [{ posts, more }, stats, profile] = await Promise.all([
    listPosts({ user: v.user, authorId: v.user.id }),
    myFeedStats(v.user.id),
    db.user.findUnique({ where: { id: v.user.id }, select: { username: true } }),
  ]);
  const handle = profile?.username;
  const stat = (icon: React.ReactNode, value: number, label: string) => (
    <div className="rounded-2xl bg-white/70 px-4 py-3 ring-1 ring-line/70 dark:bg-white/[0.04]">
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted">{icon}{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums text-ink">{value.toLocaleString('vi-VN')}</p>
    </div>
  );

  return (
    <div className="min-w-0">
      <header className="relative isolate mb-5 overflow-hidden rounded-3xl border border-line bg-white/60 p-5 sm:p-6 dark:bg-white/[0.03]">
        <div aria-hidden className="pointer-events-none absolute -right-10 -top-16 -z-10 h-48 w-48 rounded-full bg-gradient-to-br from-primary/20 to-violet-500/20 blur-3xl" />
        <div className="flex flex-wrap items-center gap-4">
          <Avatar src={v.user.image} name={v.user.name} size={64} className="ring-4 ring-white dark:ring-slate-900" />
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-display font-medium tracking-tight text-ink">{v.user.name ?? 'Bạn'}</h1>
            <p className="mt-0.5 text-sm text-muted">{handle ? `@${handle} · ` : ''}Bài bạn đã chia sẻ trên Cộng đồng</p>
          </div>
          {handle && (
            <Link href={`/@${handle}`} className="ui-pill ui-pill-glass inline-flex items-center gap-1.5 !h-9 text-sm">
              Trang cá nhân<ArrowUpRight className="h-4 w-4" />
            </Link>
          )}
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {stat(<PenLine className="h-3.5 w-3.5 text-primary" />, stats.posts, 'Bài viết')}
          {stat(<Heart className="h-3.5 w-3.5 text-rose-500" />, stats.likes, 'Lượt thích')}
          {stat(<MessageCircle className="h-3.5 w-3.5 text-violet-500" />, stats.comments, 'Bình luận nhận')}
          {stat(<Bot className="h-3.5 w-3.5 text-sky-500" />, stats.aiPosts, 'Đăng qua AI')}
        </div>
      </header>

      <FeedList initial={posts} more={more} mine me={v.me} isAdmin={v.isAdmin} spaces={v.spaces} canPost
        emptyTitle="Bạn chưa đăng bài nào" emptyHint="Viết bài đầu tiên ở ô bên trên, hoặc nhờ AI của bạn đăng qua Lenote MCP." />
    </div>
  );
}
