import { MetadataRoute } from 'next';
import { db } from '@/lib/db';
import { SITE_URL } from '@/lib/seo';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Static routes
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: SITE_URL,              changeFrequency: 'daily',   priority: 1 },
    { url: `${SITE_URL}/explore`,  changeFrequency: 'daily',   priority: 0.9 },
    { url: `${SITE_URL}/topics`,   changeFrequency: 'weekly',  priority: 0.8 },
    { url: `${SITE_URL}/glossary`,  changeFrequency: 'weekly',  priority: 0.8 },
    { url: `${SITE_URL}/mcp`,       changeFrequency: 'monthly', priority: 0.5 },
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
    select: { slug: true, updatedAt: true },
  });
  const productRoutes: MetadataRoute.Sitemap = products.map(p => ({
    url:             `${SITE_URL}/shop/${p.slug}`,
    lastModified:    p.updatedAt,
    changeFrequency: 'weekly',
    priority:        0.6,
  }));

  return [...staticRoutes, ...articleRoutes, ...topicRoutes, ...glossaryRoutes, ...productRoutes, ...profileRoutes];
}
