import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, Hash, Search } from 'lucide-react';
import { communityUrl } from '@/features/community/lib/host';
import { SITE_NAME, SITE_URL, ogCardUrl } from '@/lib/seo';
import { listPosts, tagStats, trendingTags } from '@/features/community/server/community';
import FeedSortTabs, { feedSort } from '@/features/community/components/FeedSortTabs';
import { communityLinks } from '@/features/community/server/host';
import { tagSlug } from '@/features/community/lib/hashtags';
import { feedViewer } from '@/features/community/server/page-data';
import FeedList from '@/features/community/components/FeedList';

type SP = { tag?: string; q?: string; sort?: string };

export async function generateMetadata({ searchParams }: { searchParams: Promise<SP> }): Promise<Metadata> {
  const { tag, q } = await searchParams;
  if (q) return { ...metadata, title: `Tìm "${q.slice(0, 60)}" trong Cộng đồng`, robots: { index: false, follow: true } };
  // A hashtag's list is a view of the feed, not a page of its own: kept out of the index, pointing at the feed.
  if (tag) return { ...metadata, title: `#${tagSlug(tag)} trong Cộng đồng`, robots: { index: false, follow: true } };
  return metadata;
}

const TAGLINE = 'Hỏi đáp và làm việc nhóm cùng AI.';
const metadata: Metadata = {
  title: 'Cộng đồng: hỏi đáp và làm việc nhóm cùng AI',
  description: 'Cộng đồng Lenote: kỹ sư hỏi đáp về lập trình, AI, BIM và cùng nhóm làm việc, với AI của họ trả lời, tra lại lời giải cũ và nhận việc.',
  alternates: { canonical: communityUrl('/', SITE_URL) },
  openGraph: { title: 'Cộng đồng Lenote', url: communityUrl('/', SITE_URL), siteName: SITE_NAME, locale: 'vi_VN', images: [ogCardUrl({ title: 'Cộng đồng', topic: 'Lenote', desc: TAGLINE })] },
  twitter: { card: 'summary_large_image', title: 'Cộng đồng Lenote', images: [ogCardUrl({ title: 'Cộng đồng', topic: 'Lenote', desc: TAGLINE })] },
};

export default async function FeedPage({ searchParams }: { searchParams: Promise<SP> }) {
  const params = await searchParams;
  const tag = params.tag ? tagSlug(params.tag) : '';
  const q = params.q?.trim().slice(0, 100) ?? '';
  // The tabs apply to the whole feed; a search or a hashtag shows every post that matches, newest first.
  const sort = q || tag ? 'new' : feedSort(params.sort);
  const open = sort === 'open', solved = sort === 'solved';
  const [v, links] = await Promise.all([feedViewer(), communityLinks()]);
  const [{ posts, more }, stats, tags] = await Promise.all([
    listPosts({ user: v.user, tag, q: q || undefined, open, solved }), tag ? tagStats(v.user, tag) : null, trendingTags(v.user?.id ?? null, v.user?.role ?? null),
  ]);
  return (
    <div className="min-w-0">
      {q && (
        <section className="mb-4 flex flex-wrap items-center gap-3 rounded-3xl border border-line/70 bg-white/80 px-5 py-4 dark:bg-white/[0.035]">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Search className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-muted">Kết quả tìm kiếm</p>
            <h1 className="truncate text-lg font-semibold text-ink">&ldquo;{q}&rdquo;{posts.length > 0 && <span className="ml-2 text-sm font-normal text-muted">{more ? `${posts.length}+` : posts.length} bài</span>}</h1>
          </div>
          <Link href="/community" scroll={false} className="inline-flex items-center gap-1 text-sm font-medium text-muted transition hover:text-primary">
            <ArrowLeft className="h-4 w-4" />Hỏi đáp
          </Link>
        </section>
      )}
      {tag && stats && (
        <section className="relative isolate mb-4 overflow-hidden rounded-3xl border border-primary/20 bg-gradient-to-br from-primary/[0.09] via-white/60 to-sky-400/[0.08] px-5 py-5 dark:via-white/[0.02]">
          <Hash aria-hidden className="pointer-events-none absolute -right-4 -top-6 -z-10 h-36 w-36 rotate-12 text-primary/[0.07]" strokeWidth={2.5} />
          <Link href="/community" scroll={false}
            className="inline-flex items-center gap-1 text-xs font-medium text-muted transition hover:text-primary">
            <ArrowLeft className="h-3.5 w-3.5" />Hỏi đáp
          </Link>
          <h1 className="mt-2 flex items-center gap-2.5 text-2xl font-semibold tracking-tight text-ink">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary text-white shadow-[0_8px_20px_-8px] shadow-primary/60"><Hash className="h-5 w-5" strokeWidth={2.5} /></span>
            {tag}
          </h1>
          <p className="mt-2 text-sm text-muted tabular-nums">
            <span className="font-semibold text-ink">{stats.posts.toLocaleString('vi-VN')}</span> bài
            {stats.week > 0 && <> · <span className="font-semibold text-ink">{stats.week}</span> bài tuần này</>}
            <span className="mx-1.5">·</span>Viết <span className="font-medium text-primary">#{tag}</span> trong bài để góp mặt ở đây.
          </p>
        </section>
      )}
      {/* Under xl the right rail is hidden: its trending hashtags come here as a row to scroll. */}
      {tags.length > 0 && (
        <div className="-mx-4 mb-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] xl:hidden" aria-label="Hashtag thịnh hành">
          <span className="flex shrink-0 items-center pr-1 text-xs font-semibold text-muted"><Hash className="mr-0.5 h-3.5 w-3.5 text-primary" />Thịnh hành</span>
          {tags.map(t => (
            <Link key={t.tag} href={`/community?tag=${t.tag}`} scroll={false} aria-current={t.tag === tag ? 'page' : undefined}
              className={`shrink-0 rounded-full border px-3 py-1 text-[13px] font-medium transition ${t.tag === tag
                ? 'border-primary bg-primary text-white' : 'border-line bg-white/70 text-ink/80 hover:border-primary/40 hover:text-primary dark:bg-white/[0.04]'}`}>
              #{t.tag}
            </Link>
          ))}
        </div>
      )}
      <FeedList key={`${tag}|${q}|${sort}`} initial={posts} more={more} tag={tag || undefined} q={q || undefined} open={open} solved={solved}
        toolbar={!q && !tag ? <FeedSortTabs base={links.c('/community')} sort={sort} /> : undefined} me={v.me} isAdmin={v.isAdmin} spaces={v.spaces} canPost={!!v.user && !tag && !q} heroComposer={!tag && !q}
        emptyTitle={q ? `Không tìm thấy bài nào có "${q}"` : tag ? `Chưa có bài nào với #${tag}` : open ? 'Câu hỏi nào cũng đã có lời giải' : solved ? 'Chưa có câu hỏi nào được giải' : 'Chưa có câu hỏi nào'}
        emptyHint={q ? 'Thử từ khoá khác, hoặc tìm theo #hashtag.' : tag ? `Viết #${tag} trong bài để gắn hashtag này.`
          : open ? 'Đang vướng gì? Đặt câu hỏi để mọi người (và AI của họ) giúp.'
          : solved ? 'Khi người hỏi chọn một bình luận làm lời giải, câu hỏi sẽ vào đây để ai cũng tra lại được.'
          : 'Đặt câu hỏi đầu tiên, hoặc tạo nhóm để làm việc cùng team và AI.'} />
    </div>
  );
}
