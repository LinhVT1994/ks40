import { auth } from '@/auth';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getArticlesAction } from '@/features/articles/actions/article';
import { getTopicBySlugAction, getTopicTreeAction, getTopicFollowStatus } from '@/features/admin/actions/topic';
import type { TopicItem } from '@/features/admin/actions/topic';
import { db } from '@/lib/db';
import TopicPageClient from '@/features/member/components/TopicPageClient';
import { SITE_URL, SITE_NAME, ogCardUrl } from '@/lib/seo';
import JsonLd from '@/components/shared/JsonLd';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const topic = await getTopicBySlugAction(slug);
  if (!topic) return {};

  const count       = await db.article.count({ where: { topicId: topic.id, status: 'PUBLISHED' } });
  // "Lập trình" reads "học lập trình" mid-sentence; acronyms like "BIM & CAD" stay as they are.
  const inText      = /^\p{Lu}\p{Ll}/u.test(topic.label) ? topic.label[0].toLocaleLowerCase('vi') + topic.label.slice(1) : topic.label;
  // Keyword-first title: what people type ("học X", "X tiếng Việt") plus the topic name.
  const title       = `${topic.label}: bài viết và hướng dẫn tiếng Việt`;
  const description = (topic as any).description
    ?? `${count > 0 ? `${count} bài viết` : 'Bài viết'} về ${inText} bằng tiếng Việt trên ${SITE_NAME}: hướng dẫn từ cơ bản đến nâng cao, kinh nghiệm thực tế và thuật ngữ chuyên ngành.`;
  const keywords    = [topic.label, `học ${inText}`, `${inText} tiếng Việt`, `tài liệu ${inText}`, `hướng dẫn ${inText}`, SITE_NAME];
  const ogImage     = ogCardUrl({ title: topic.label, topic: 'Chủ đề', desc: `${count > 0 ? `${count} bài viết` : 'Bài viết'} và hướng dẫn tiếng Việt về ${inText}.` });

  return {
    title,
    description,
    keywords,
    alternates: { canonical: `/topic/${slug}` },
    // Empty topics are thin pages: keep them out of the index until they have articles.
    robots:     count > 0 ? { index: true, follow: true } : { index: false, follow: true },
    openGraph: {
      type:        'website',
      url:         `${SITE_URL}/topic/${slug}`,
      title:       `${topic.label} | ${SITE_NAME}`,
      description,
      siteName:    SITE_NAME,
      images:      [{ url: ogImage, width: 1200, height: 630, alt: topic.label }],
    },
    twitter: {
      card:   'summary_large_image',
      title:  `${topic.label} | ${SITE_NAME}`,
      description,
      images: [ogImage],
    },
  };
}

export default async function TopicPage({ params }: Props) {
  const { slug } = await params;
  const session = await auth();
  const isLoggedIn = !!session?.user;

  const [topic, allTopicsTree] = await Promise.all([
    getTopicBySlugAction(slug),
    getTopicTreeAction(),
  ]);

  if (!topic) notFound();

  // Determine parent/child relationship
  const isParent = !topic.parentId;
  let children: TopicItem[] = [];
  let parentTopic: TopicItem | null = null;

  if (isParent) {
    const treeNode = allTopicsTree.find(t => t.id === topic.id);
    children = (treeNode?.children ?? []).filter(c => c.enabled);
    parentTopic = topic;
  } else {
    const parent = allTopicsTree.find(t => t.id === topic.parentId);
    if (parent) {
      parentTopic = parent;
      children = (parent.children ?? []).filter(c => c.enabled);
    }
  }

  // Follow the specific topic being viewed (more granular and matches user expectation for sidebar)
  const followTopicId = topic.id;
  const [{ articles, totalPages, total }, followStatus, childCounts] = await Promise.all([
    getArticlesAction({ topicId: topic.id, limit: 20 }),
    getTopicFollowStatus(followTopicId),
    children.length > 0
      ? db.topic.findMany({
          where: { id: { in: children.map(c => c.id) } },
          select: { id: true, _count: { select: { articles: true } } },
        })
      : Promise.resolve([]),
  ]);

  const childCountMap: Record<string, number> = {};
  for (const c of childCounts) childCountMap[c.id] = c._count.articles;

  const topicUrl = `${SITE_URL}/topic/${slug}`;
  const collectionJsonLd = {
    '@context': 'https://schema.org',
    '@type':    'CollectionPage',
    name:       topic.label,
    description: (topic as any).description ?? `Khám phá các bài viết về ${topic.label} trên ${SITE_NAME}`,
    url:        topicUrl,
    mainEntity: {
      '@type': 'ItemList',
      itemListElement: articles.map((a, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        url: `${SITE_URL}/article/${a.slug}`,
        name: a.title,
      })),
    },
    breadcrumb: {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Trang chủ', item: SITE_URL },
        { '@type': 'ListItem', position: 2, name: topic.label, item: topicUrl },
      ],
    },
  };

  return (
    <div className="min-h-screen">
      <JsonLd data={collectionJsonLd} />
      <TopicPageClient
      topic={isParent ? topic : { ...topic, emoji: parentTopic?.emoji ?? topic.emoji }}
      parentTopic={parentTopic}
      children={children}
      childCounts={childCountMap}
      isParent={isParent}
      currentSlug={slug}
      initialArticles={articles}
      totalPages={totalPages}
      totalArticles={total}
      isLoggedIn={isLoggedIn}
      initialFollowing={followStatus.isFollowing}
      followerCount={followStatus.followerCount}
      followTopicId={followTopicId}
    />
    </div>
  );
}
