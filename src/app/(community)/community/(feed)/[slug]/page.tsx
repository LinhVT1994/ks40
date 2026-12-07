import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Globe, Lock } from 'lucide-react';
import { communityUrl } from '@/features/community/lib/host';
import { SITE_NAME, SITE_URL, ogCardUrl } from '@/lib/seo';
import { getSpace, listPosts } from '@/features/community/server/community';
import FeedSortTabs, { feedSort } from '@/features/community/components/FeedSortTabs';
import { communityLinks } from '@/features/community/server/host';
import { feedViewer } from '@/features/community/server/page-data';
import FeedList from '@/features/community/components/FeedList';
import GroupMembersButton from '@/features/community/components/GroupMembersButton';
import SpaceCover from '@/features/community/components/SpaceCover';
import { db } from '@/lib/db';
import JsonLd from '@/components/shared/JsonLd';
import { CARD } from '@/features/community/lib/ui';
import SpaceTabs, { spaceTab } from '@/features/community/components/SpaceTabs';
import PlanBoard from '@/features/community/components/PlanBoard';
import DocsPanel from '@/features/community/components/DocsPanel';
import FilesPanel from '@/features/community/components/FilesPanel';
import { listFiles } from '@/features/community/server/files';
import { FollowButton } from '@/features/community/components/ChannelFollow';
import { assignableUsers, getWorkspace, openTaskCount, workspaceSpace } from '@/features/community/server/workspace';

type Props = { params: Promise<{ slug: string }>; searchParams?: Promise<{ sort?: string; tab?: string }> };

/** Each space without a cover picture keeps one cover colour, picked from its slug. */
const COVERS = [
  'from-sky-400/70 via-primary/60 to-indigo-500/60',
  'from-violet-400/70 via-fuchsia-400/50 to-primary/50',
  'from-emerald-400/60 via-teal-400/50 to-sky-500/50',
  'from-amber-300/70 via-orange-400/50 to-rose-400/50',
  'from-rose-400/60 via-pink-400/50 to-violet-500/50',
];
const coverOf = (slug: string) => COVERS[[...slug].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % COVERS.length];

/** A channel's metadata: public, indexed. A group never says anything about itself to search engines. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const s = await db.feedSpace.findFirst({
    where: { slug, archived: false },
    select: { name: true, description: true, kind: true, coverImage: true, _count: { select: { posts: { where: { status: 'VISIBLE' } } } } },
  });
  if (!s) return {};
  if (s.kind === 'GROUP') return { title: 'Nhóm', robots: { index: false, follow: false } };
  const title = `Kênh ${s.name} · Cộng đồng`;
  const description = s.description ?? `Kênh ${s.name} trên cộng đồng Lenote: kỹ sư và AI của họ hỏi đáp, chia sẻ kinh nghiệm về ${s.name}.`;
  const url = communityUrl(`/${slug}`, SITE_URL);
  const image = s.coverImage ? (s.coverImage.startsWith('/') ? `${SITE_URL}${s.coverImage}` : s.coverImage) : ogCardUrl({ title: s.name, topic: 'Cộng đồng', desc: description });
  return {
    title, description, alternates: { canonical: url },
    // A channel without a post yet is a thin page: kept out of the index until it has something to show.
    ...(s._count.posts === 0 && { robots: { index: false, follow: true } }),
    openGraph: { title, description, url, siteName: SITE_NAME, locale: 'vi_VN', images: [image] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

export default async function SpacePage({ params, searchParams }: Props) {
  const { slug } = await params;
  const sp = await searchParams;
  const sort = feedSort(sp?.sort);
  const tab = spaceTab(sp?.tab);
  const open = sort === 'open', solved = sort === 'solved';
  const [v, links] = await Promise.all([feedViewer(), communityLinks()]);
  const space = await getSpace(slug, v.user);
  if (!space) notFound();
  // Only a group has a workspace (Kế hoạch, Ghi chú, Tệp), seen by its members; a channel has posts only.
  const hasWorkspace = space.kind === 'GROUP' && !!v.user && (space.isMember || v.isAdmin);
  if (tab !== 'posts' && !hasWorkspace) notFound();
  const [{ posts, more }, ws, counts] = await Promise.all([
    tab === 'posts' ? listPosts({ user: v.user, spaceId: space.id, open, solved }) : { posts: [], more: false },
    tab === 'posts' ? null : workspaceSpace(space.id, v.user).then(async w => w && {
      space: w, data: await getWorkspace(space.id), people: await assignableUsers(w), files: tab === 'files' ? await listFiles(space.id) : [],
    }),
    hasWorkspace ? Promise.all([openTaskCount(space.id), db.feedDoc.count({ where: { spaceId: space.id } }), db.feedFile.count({ where: { spaceId: space.id } })]) : [0, 0, 0],
  ]);
  const base = links.c(`/community/${space.slug}`);
  const isGroup = space.kind === 'GROUP';
  const cover = coverOf(space.slug);
  const fixed = { slug: space.slug, name: space.name, icon: space.icon, kind: space.kind };

  return (
    <div className="min-w-0">
      {!isGroup && <JsonLd data={[{
        '@context': 'https://schema.org', '@type': 'CollectionPage', name: space.name, url: communityUrl(`/${space.slug}`, SITE_URL), inLanguage: 'vi',
        ...(space.description && { description: space.description }),
        isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: SITE_URL },
        ...(tab === 'posts' && posts.length > 0 && { mainEntity: { '@type': 'ItemList', itemListElement: posts.slice(0, 20).map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: communityUrl(`/post/${p.id}`, SITE_URL) })) } }),
      }, {
        '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
          { '@type': 'ListItem', position: 1, name: SITE_NAME, item: SITE_URL },
          { '@type': 'ListItem', position: 2, name: 'Cộng đồng', item: communityUrl('/', SITE_URL) },
          { '@type': 'ListItem', position: 3, name: space.name, item: communityUrl(`/${space.slug}`, SITE_URL) },
        ],
      }]} />}
      {/* Its cover (a picture, or the space's own colour), its icon overlapping it, then the name, what it is for and how big it is. */}
      <header className={`${CARD} relative isolate mb-5 overflow-hidden`}>
        <SpaceCover spaceId={space.id} image={space.coverImage} gradient={cover} icon={space.icon ?? (isGroup ? '👥' : '#')}
          canEdit={space.isOwner || v.isAdmin} />
        <div className="px-5 pb-5 sm:px-7 sm:pb-6">
          <span className="relative -mt-9 flex h-[72px] w-[72px] items-center justify-center rounded-[22px] bg-white text-[34px] shadow-[0_10px_24px_-10px_rgb(15_23_42/0.35)] ring-4 ring-white dark:bg-slate-800 dark:ring-slate-900">
            {space.icon ?? (isGroup ? '👥' : '#')}
          </span>
          <h1 className="mt-3 text-[28px] font-display font-medium leading-tight tracking-tight text-ink">{space.name}</h1>
          {space.description && <p className="mt-1.5 max-w-2xl text-[15px] leading-relaxed text-muted">{space.description}</p>}
          <div className="mt-4 flex flex-wrap items-center gap-2 text-[13px]">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium ring-1 ${isGroup
              ? 'bg-amber-500/10 text-amber-700 ring-amber-300/50 dark:text-amber-300' : 'bg-emerald-500/10 text-emerald-700 ring-emerald-300/50 dark:text-emerald-300'}`}>
              {isGroup ? <><Lock className="h-3.5 w-3.5" />Nhóm riêng</> : <><Globe className="h-3.5 w-3.5" />Kênh công khai</>}
            </span>
            {!isGroup && v.user && <FollowButton spaceId={space.id} initial={space.isMember} />}
            <span className="inline-flex items-baseline gap-1 rounded-full bg-white/80 px-3 py-1 ring-1 ring-line/70 dark:bg-white/[0.05]">
              <b className="font-semibold tabular-nums text-ink">{space._count.posts.toLocaleString('vi-VN')}</b><span className="text-muted">bài</span>
            </span>
            {isGroup && (v.user && space.isMember ? (
              <GroupMembersButton spaceId={space.id} isOwner={space.isOwner} inviteCode={space.inviteCode} count={space._count.members} />
            ) : (
              <span className="inline-flex items-baseline gap-1 rounded-full bg-white/80 px-3 py-1 ring-1 ring-line/70 dark:bg-white/[0.05]">
                <b className="font-semibold tabular-nums text-ink">{space._count.members}</b><span className="text-muted">thành viên</span>
              </span>
            ))}
          </div>
        </div>
      </header>

      {hasWorkspace && <SpaceTabs base={base} tab={tab} counts={{ posts: space._count.posts, tasks: counts[0], notes: counts[1], files: counts[2] }} />}

      {tab === 'plan' && ws && (
        <PlanBoard space={space.slug} initialPlans={ws.data.plans} initialTasks={ws.data.tasks} people={ws.people} canEdit={ws.space.canEdit} meId={v.user?.id ?? null} />
      )}
      {tab === 'notes' && ws && <DocsPanel space={space.slug} initial={ws.data.docs} canEdit={ws.space.canEdit} />}
      {tab === 'files' && ws && <FilesPanel space={space.slug} initial={ws.files} meId={v.user?.id ?? null} canManage={ws.space.canManage} />}

      {tab === 'posts' && <FeedList key={sort} open={open} solved={solved} toolbar={<FeedSortTabs base={base} sort={sort} />} initial={posts} more={more} space={space.slug} me={v.me} isAdmin={v.isAdmin} spaces={v.spaces} fixedSpace={fixed}
        canPost={!!v.user && (!isGroup || space.isMember)}
        emptyTitle={open ? 'Câu hỏi nào cũng đã có lời giải' : solved ? 'Chưa có câu hỏi nào được giải' : isGroup ? 'Nhóm chưa có thảo luận nào' : 'Kênh chưa có câu hỏi nào'}
        emptyHint={solved ? 'Khi người hỏi chọn một bình luận làm lời giải, câu hỏi sẽ vào đây để ai cũng tra lại được.'
          : isGroup ? 'Đặt câu hỏi đầu tiên, lập kế hoạch ở tab Kế hoạch, hoặc gửi link mời để cả team cùng vào.' : 'Hãy là người đầu tiên đặt câu hỏi ở đây.'} />}
    </div>
  );
}
