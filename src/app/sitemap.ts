import { getVisibleCategories } from '@/features/shop/server/categories';
import { MetadataRoute } from 'next';
import { db } from '@/lib/db';
import { SITE_URL } from '@/lib/seo';
import { notesOrigin } from '@/features/notes/host';
import { communityUrl } from '@/features/community/lib/host';
import { communityEnabled } from '@/features/community/lib/enabled';
import { teamsEnabled } from '@/features/tools/teams/lib/enabled';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Static routes
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: SITE_URL,              changeFrequency: 'daily',   priority: 1 },
    { url: `${SITE_URL}/explore`,  changeFrequency: 'daily',   priority: 0.9 },
    { url: `${SITE_URL}/topics`,   changeFrequency: 'weekly',  priority: 0.8 },
    { url: `${SITE_URL}/glossary`,  changeFrequency: 'weekly',  priority: 0.8 },
    { url: `${SITE_URL}/tools`,  changeFrequency: 'monthly',  priority: 0.5 },
    { url: `${SITE_URL}/tools/prompts`,  changeFrequency: 'weekly',  priority: 0.7 },
    ...(teamsEnabled() ? [{ url: `${SITE_URL}/tools/teams`, changeFrequency: 'weekly' as const, priority: 0.6 }] : []),
    { url: `${SITE_URL}/mcp`,       changeFrequency: 'monthly', priority: 0.5 },
    // Sổ note's landing page, when Sổ note is not a site of its own (notes.lenote.dev lists it in its own sitemap).
    ...(notesOrigin() ? [] : [{ url: `${SITE_URL}/ghi-chu`, changeFrequency: 'weekly' as const, priority: 0.8 }]),
    { url: `${SITE_URL}/shop`,      changeFrequency: 'daily',   priority: 0.7 },
    { url: `${SITE_URL}/authors`,   changeFrequency: 'weekly',  priority: 0.6 },
    { url: `${SITE_URL}/privacy`,  changeFrequency: 'monthly', priority: 0.2 },
    { url: `${SITE_URL}/terms`,    changeFrequency: 'monthly', priority: 0.2 },
  ];

  // Dynamic article routes (exclude PRIVATE)
  const articles = await db.article.findMany({
    where:  { status: 'PUBLISHED', audience: { not: 'PRIVATE' } },
    select: { slug: true, updatedAt: true, audience: true, authorId: true },
    orderBy: { publishedAt: 'desc' },
  });

  const articleRoutes: MetadataRoute.Sitemap = articles.map(a => ({
    url:             `${SITE_URL}/article/${a.slug}`,
    lastModified:    a.updatedAt,
    changeFrequency: 'weekly',
    priority:        a.audience === 'PUBLIC' ? 0.8 : 0.6,
  }));

  // Topic routes — only enabled topics that có ít nhất 1 published non-private article
  const topics = await db.topic.findMany({
    where: {
      enabled:  true,
      articles: { some: { status: 'PUBLISHED', audience: { not: 'PRIVATE' } } },
    },
    select: { slug: true },
  });

  const topicRoutes: MetadataRoute.Sitemap = topics.map(t => ({
    url:             `${SITE_URL}/topic/${t.slug}`,
    changeFrequency: 'weekly',
    priority:        0.6,
  }));

  // Glossary Term routes
  const glossaryTerms = await db.glossaryTerm.findMany({
    where: { status: 'PUBLISHED' },
    select: { slug: true, updatedAt: true },
  });

  const glossaryRoutes: MetadataRoute.Sitemap = glossaryTerms.map(gt => ({
    url:             `${SITE_URL}/glossary/${gt.slug}`,
    lastModified:    gt.updatedAt,
    changeFrequency: 'weekly',
    priority:        0.7,
  }));

  const prompts = await db.prompt.findMany({
    where: { status: 'PUBLISHED' },
    select: { slug: true, updatedAt: true },
  });
  const promptRoutes: MetadataRoute.Sitemap = prompts.map(p => ({
    url:             `${SITE_URL}/tools/prompts/${p.slug}`,
    lastModified:    p.updatedAt,
    changeFrequency: 'monthly',
    priority:        0.6,
  }));

  const teams = !teamsEnabled() ? [] : await db.aiTeam.findMany({ where: { status: 'PUBLISHED' }, select: { slug: true, updatedAt: true } });
  const teamRoutes: MetadataRoute.Sitemap = teams.map(t => ({
    url: `${SITE_URL}/tools/teams/${t.slug}`, lastModified: t.updatedAt, changeFrequency: 'monthly', priority: 0.6,
  }));

  // Prompt library landing pages: one per topic and per kind of work that has published prompts.
  const [promptTopicRows, promptTaskRows] = await Promise.all([
    db.topic.findMany({ where: { enabled: true, prompts: { some: { status: 'PUBLISHED' } } }, select: { slug: true } }),
    db.promptTask.findMany({ where: { prompts: { some: { status: 'PUBLISHED' } } }, select: { slug: true } }),
  ]);
  const promptLandingRoutes: MetadataRoute.Sitemap = [
    ...promptTopicRows.map(t => `${SITE_URL}/tools/prompts?topic=${t.slug}`),
    ...promptTaskRows.map(t => `${SITE_URL}/tools/prompts?task=${t.slug}`),
  ].map(url => ({ url, changeFrequency: 'weekly', priority: 0.6 }));

  // Feed: public channels, and the posts in them from the last 90 days. Groups are private and never listed.
  const [feedChannels, feedPosts] = !communityEnabled() ? [[], []] : await Promise.all([
    // Only channels with a post (an empty one is noindex), dated by their latest post.
    db.feedSpace.findMany({
      where: { kind: 'CHANNEL', archived: false, posts: { some: { status: 'VISIBLE' } } },
      select: { slug: true, posts: { where: { status: 'VISIBLE' }, select: { createdAt: true }, orderBy: { createdAt: 'desc' }, take: 1 } },
    }),
    db.feedPost.findMany({
      where: { status: 'VISIBLE', space: { kind: 'CHANNEL', archived: false }, author: { status: 'ACTIVE' }, createdAt: { gte: new Date(Date.now() - 90 * 86400_000) } },
      select: { id: true, updatedAt: true }, orderBy: { createdAt: 'desc' }, take: 2000,
    }),
  ]);
  const feedRoutes: MetadataRoute.Sitemap = !communityEnabled() ? [] : [
    { url: communityUrl('/', SITE_URL), changeFrequency: 'hourly', priority: 0.7 },
    ...feedChannels.map(c => ({ url: communityUrl(`/${c.slug}`, SITE_URL), lastModified: c.posts?.[0]?.createdAt, changeFrequency: 'daily' as const, priority: 0.6 })),
    ...feedPosts.map(p => ({ url: communityUrl(`/post/${p.id}`, SITE_URL), lastModified: p.updatedAt, changeFrequency: 'weekly' as const, priority: 0.4 })),
  ];

  // Profile routes — chỉ tác giả có bài public
  const authorIds = Array.from(new Set(articles.map(a => a.authorId))).filter(Boolean);
  const users = await db.user.findMany({
    where: { id: { in: authorIds } },
    select: { id: true, username: true },
  });

  const profileRoutes: MetadataRoute.Sitemap = users.map(u => ({
    url:             `${SITE_URL}/@${u.username || u.id}`,
    changeFrequency: 'weekly',
    priority:        0.5,
  }));

  // Shop products on sale (same rule as the shop listing).
  const products = await db.product.findMany({
    where: { status: 'PUBLISHED', seller: { status: 'ACTIVE', canSell: true } },
    select: { slug: true, updatedAt: true, category: true },
  });
  const shopCategories = new Set((await getVisibleCategories()).map(c => c.slug));
  const productRoutes: MetadataRoute.Sitemap = products.map(p => ({
    url:             `${SITE_URL}/shop/${p.slug}`,
    lastModified:    p.updatedAt,
    changeFrequency: 'weekly',
    priority:        0.6,
  }));

  // Shop categories with something in them, each last changed with its newest product.
  const categoryRoutes: MetadataRoute.Sitemap = [...new Set(products.map(p => p.category))].filter(c => shopCategories.has(c)).map(c => ({
    url:             `${SITE_URL}/shop?category=${c}`,
    lastModified:    new Date(Math.max(...products.filter(p => p.category === c).map(p => p.updatedAt.getTime()))),
    changeFrequency: 'weekly',
    priority:        0.5,
  }));

  return [...staticRoutes, ...articleRoutes, ...topicRoutes, ...glossaryRoutes, ...promptRoutes, ...promptLandingRoutes, ...teamRoutes, ...feedRoutes, ...productRoutes, ...categoryRoutes, ...profileRoutes];
}
