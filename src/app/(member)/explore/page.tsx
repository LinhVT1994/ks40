import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { auth } from '@/auth';
import WelcomeSection from '@/features/member/components/WelcomeSection';
import FeatureCards from '@/features/member/components/FeatureCards';
import { getTrendingAuthors } from '@/features/member/server/trending';
import { getArticlesAction, getPopularTagsAction } from '@/features/articles/actions/article';
import { getEnabledTopicsAction } from '@/features/admin/actions/topic';
import { getReadHistoryAction } from '@/features/articles/actions/read-history';
import MemberContainer from '@/components/layout/MemberContainer';
import { SITE_NAME, SITE_URL, ogCardUrl } from '@/lib/seo';
import JsonLd from '@/components/shared/JsonLd';
import BookBuddy from '@/components/shared/BookBuddy';
import FeaturedArticles from '@/features/articles/components/FeaturedArticles';
import { getFeaturedArticles } from '@/features/articles/server/featured';

type Props = { searchParams: Promise<{ page?: string | string[] }> };

/** ?page=N of the feed; anything that is not a whole number above 1 is the first page. */
const pageOf = (v?: string | string[]) => (typeof v === 'string' && /^[1-9]\d{0,4}$/.test(v) ? Number(v) : 1);

const baseMetadata: Metadata = {
  title: 'Bài viết mới về lập trình, AI, DevOps và BIM',
  description: 'Đọc bài viết mới và nổi bật trên Lenote: lập trình, trí tuệ nhân tạo, DevOps, dữ liệu, BIM/Revit và kết cấu. Viết bằng tiếng Việt, dễ hiểu, áp dụng được ngay.',
  keywords: ['bài viết lập trình', 'blog công nghệ tiếng Việt', 'hướng dẫn DevOps', 'AI cho lập trình viên', 'học Revit', 'BIM tiếng Việt'],
  alternates: { canonical: '/explore' },
  openGraph: { title: 'Bài viết mới trên Lenote', description: 'Bài viết tiếng Việt về lập trình, AI, DevOps, dữ liệu và BIM.', url: `${SITE_URL}/explore`, images: [ogCardUrl({ title: 'Bài viết mới', topic: 'Khám phá', desc: 'Lập trình, AI, DevOps, dữ liệu và BIM bằng tiếng Việt.' })] },
};

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const page = pageOf((await searchParams).page);
  if (page === 1) return baseMetadata;
  // Each page lists different articles, so it is its own canonical.
  return {
    ...baseMetadata,
    title: `${baseMetadata.title} - Trang ${page}`,
    alternates: { canonical: `/explore?page=${page}` },
    openGraph: { ...baseMetadata.openGraph, url: `${SITE_URL}/explore?page=${page}` },
  };
}

export default async function ExplorePage({ searchParams }: Props) {
  const page = pageOf((await searchParams).page);
  const session = await auth();
  const user    = session?.user as { role?: string; name?: string; id?: string } | undefined;
  const isLoggedIn = !!session?.user;

  // For Explore page, we always show the "Public Discovery" view
  // even if logged in, but we pass the actual login status to the components
  
  const [tags, allTopics, history] = await Promise.all([
    getPopularTagsAction(15),
    getEnabledTopicsAction(),
    isLoggedIn ? getReadHistoryAction().catch(() => []) : Promise.resolve([]),
  ]);
  
  // Guest-style curated topics (Top 10 by article count)
  const curatedTopics = [...allTopics]
    .sort((a, b) => (b._count?.articles ?? 0) - (a._count?.articles ?? 0))
    .slice(0, 15);

  // Discovery Articles (Strictly newest articles)
  const [{ articles: discoveryArticles, totalPages: discoveryTotalPages }, featured, trendingAuthors] = await Promise.all([
    getArticlesAction({ limit: 20, page }),
    getFeaturedArticles(4),
    getTrendingAuthors(user?.id),
  ]);

  if (page > 1 && discoveryArticles.length === 0) notFound();

  const exploreJsonLd = {
    '@context': 'https://schema.org',
    '@type':    'CollectionPage',
    'name':     `Khám phá tri thức | ${SITE_NAME}`,
    'description': 'Khám phá những bài viết mới nhất, các chủ đề công nghệ thịnh hành và tri thức từ cộng đồng kỹ sư phần mềm tại Lenote.',
    'url':      page > 1 ? `${SITE_URL}/explore?page=${page}` : `${SITE_URL}/explore`,
    'mainEntity': {
      '@type': 'ItemList',
      'itemListElement': discoveryArticles.map((a, i) => ({
        '@type': 'ListItem',
        'position': (page - 1) * 20 + i + 1,
        'url': `${SITE_URL}/article/${a.slug}`,
        'name': a.title,
      })),
    },
  };

  return (
    <MemberContainer>
      <JsonLd data={exploreJsonLd} />
      <div className="mt-6 sm:mt-10 mb-8 flex items-center justify-between gap-4 border-b border-line pb-8">
        <div className="min-w-0">
        <p className="ui-eyebrow mb-4">Dành cho người ham học hỏi</p>
        <h1 className="text-3xl md:text-5xl font-medium text-ink tracking-tight font-display mb-4">
          Khám phá<span className="text-primary">.</span>
        </h1>
        <p className="text-zinc-500 dark:text-slate-400 font-medium">
          Tìm kiếm cảm hứng và tri thức mới từ cộng đồng Lenote.
        </p>
        </div>
        <BookBuddy className="hidden w-28 sm:block lg:w-36" />
      </div>

      {page === 1 && <FeaturedArticles />}

      <FeatureCards
        key={`explore-feed-${page}`}
        // For /explore, we default to the "Discovery" (Khám phá) tab as the primary
        initialFollowedArticles={[]} // Not needed if we default to discovery tab
        initialFollowedTotalPages={0}
        initialDiscoveryArticles={discoveryArticles}
        initialDiscoveryTotalPages={discoveryTotalPages}
        initialDiscoveryPage={page}
        pagePath="/explore"
        isLoggedIn={isLoggedIn}
        popularTags={tags}
        topicIds={[]} // Guests don't have followed topics
        topics={curatedTopics}
        currentUserId={user?.id}
        initialHistory={history as any}
        initialFeed="discovery"
        excludeIds={page === 1 ? featured.map(a => a.id) : []}
        trendingAuthors={trendingAuthors}
        hideShorts // Shorts is hidden on /explore for now
      />
    </MemberContainer>
  );
}
