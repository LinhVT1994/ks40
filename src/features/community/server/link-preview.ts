import 'server-only';

import { db } from '@/lib/db';
import { SITE_URL } from '@/lib/seo';
import type { Prisma } from '@prisma/client';
import { firstLenoteLink, lenoteLink, withoutTrailingLink, type LenoteLink, type LenoteLinkKind } from '../lib/links';

/*
 * The card under a post that links to Lenote: what the page is (an article, a term, a prompt, a product, a post),
 * its title, a line about it and its picture, read from Lenote's own data, never fetched over the network. Only
 * what the reader could open is shown: a private or unpublished article, a hidden product or a group's post the
 * reader is not in has no card, and the link stays a plain link.
 */

export type LinkPreview = {
  kind: LenoteLinkKind; href: string; title: string; description: string | null; image: string | null;
  /** What it is, and where: "Bài viết · Kết cấu". */
  label: string;
  /** Who and how long: "Nguyễn A · 8 phút đọc". */
  meta: string | null;
};

const siteHost = (() => { try { return new URL(SITE_URL).hostname; } catch { return undefined; } })();
const clip = (s: string | null | undefined, n = 200) => {
  const t = s?.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[#>*_`~|]+/g, ' ').replace(/\s+/g, ' ').trim();
  return t ? (t.length > n ? `${t.slice(0, n - 1)}…` : t) : null;
};
const vnd = (n: number) => (n > 0 ? `${n.toLocaleString('vi-VN')}₫` : 'Miễn phí');

/** The previews of these links, keyed by "kind:key", read in one query per kind. */
async function load(links: LenoteLink[], readable: Prisma.FeedSpaceWhereInput): Promise<Map<string, LinkPreview>> {
  const out = new Map<string, LinkPreview>();
  const keys = (k: LenoteLinkKind) => [...new Set(links.filter(l => l.kind === k).map(l => l.key))];
  const [articles, terms, prompts, products, posts] = await Promise.all([
    keys('article').length ? db.article.findMany({
      where: { slug: { in: keys('article') }, status: 'PUBLISHED', audience: { not: 'PRIVATE' } },
      select: { slug: true, title: true, summary: true, thumbnail: true, cover: true, readTime: true, audience: true, topic: { select: { label: true } }, author: { select: { name: true } } },
    }) : [],
    keys('glossary').length ? db.glossaryTerm.findMany({
      where: { slug: { in: keys('glossary') }, status: 'PUBLISHED' },
      select: { slug: true, term: true, shortDef: true, definition: true, topic: { select: { label: true } } },
    }) : [],
    keys('prompt').length ? db.prompt.findMany({
      where: { slug: { in: keys('prompt') }, status: 'PUBLISHED' },
      select: { slug: true, title: true, description: true, topic: { select: { label: true } } },
    }) : [],
    keys('product').length ? db.product.findMany({
      where: { slug: { in: keys('product') }, status: 'PUBLISHED', seller: { status: 'ACTIVE', canSell: true } },
      select: { slug: true, title: true, summary: true, coverImage: true, price: true, seller: { select: { name: true } } },
    }) : [],
    keys('post').length ? db.feedPost.findMany({
      where: { id: { in: keys('post') }, status: 'VISIBLE', space: readable },
      select: { id: true, content: true, images: true, author: { select: { name: true } }, space: { select: { name: true } } },
    }) : [],
  ]);
  for (const a of articles) out.set(`article:${a.slug}`, {
    kind: 'article', href: `/article/${a.slug}`, title: a.title, description: clip(a.summary),
    // Its own picture, else the share card Lenote draws for every article (title, author, topic).
    image: a.thumbnail ?? a.cover ?? `/og/article/${encodeURIComponent(a.slug)}`,
    label: `Bài viết · ${a.topic.label}${a.audience === 'PUBLIC' ? '' : a.audience === 'PREMIUM' ? ' · Premium' : ' · Thành viên'}`,
    meta: [a.author.name, `${a.readTime} phút đọc`].filter(Boolean).join(' · '),
  });
  for (const t of terms) out.set(`glossary:${t.slug}`, {
    kind: 'glossary', href: `/glossary/${t.slug}`, title: t.term, description: clip(t.shortDef || t.definition), image: null,
    label: `Thuật ngữ${t.topic ? ` · ${t.topic.label}` : ''}`, meta: null,
  });
  for (const p of prompts) out.set(`prompt:${p.slug}`, {
    kind: 'prompt', href: `/tools/prompts/${p.slug}`, title: p.title, description: clip(p.description), image: null,
    label: `Prompt${p.topic ? ` · ${p.topic.label}` : ''}`, meta: null,
  });
  for (const p of products) out.set(`product:${p.slug}`, {
    kind: 'product', href: `/shop/${p.slug}`, title: p.title, description: clip(p.summary), image: p.coverImage,
    label: 'Cửa hàng', meta: [p.seller.name, vnd(p.price)].filter(Boolean).join(' · '),
  });
  // A post that only shares a Lenote page (an article…) shows that page's title and picture. One level deep: a
  // post linking a post is not followed further.
  const inner = posts.map(p => {
    const l = firstLenoteLink(p.content, siteHost);
    return l && l.kind !== 'post' && !clip(withoutTrailingLink(p.content, l.path)) ? l : null;
  });
  const shared = inner.some(Boolean) ? await load(inner.filter((l): l is LenoteLink => !!l), readable) : new Map<string, LinkPreview>();
  posts.forEach((p, i) => {
    const via = inner[i] ? shared.get(`${inner[i]!.kind}:${inner[i]!.key}`) : undefined;
    out.set(`post:${p.id}`, {
      kind: 'post', href: `/community/post/${p.id}`,
      title: clip(withoutTrailingLink(p.content, inner[i]?.path), 110) ?? via?.title ?? `Bài của ${p.author.name ?? 'thành viên'}`,
      description: via ? via.label : null, image: p.images[0] ?? via?.image ?? null, label: `Cộng đồng · ${p.space.name}`, meta: p.author.name,
    });
  });
  return out;
}

/**
 * These posts, each with the card of the first Lenote link in it (when there is one the reader may open).
 * `readable`: the spaces the reader reads (readableSpaces), for a link to another post.
 */
export async function withPreviews<T extends { content: string; preview: LinkPreview | null }>(posts: T[], readable: Prisma.FeedSpaceWhereInput): Promise<T[]> {
  const links = posts.map(p => firstLenoteLink(p.content, siteHost));
  if (!links.some(Boolean)) return posts;
  const found = await load(links.filter((l): l is LenoteLink => !!l), readable);
  return posts.map((p, i) => ({ ...p, preview: (links[i] && found.get(`${links[i]!.kind}:${links[i]!.key}`)) ?? null }));
}

/** The card for one URL, for the composer while a post is being written. */
export async function previewOf(url: string, readable: Prisma.FeedSpaceWhereInput): Promise<LinkPreview | null> {
  const link = lenoteLink(url.trim(), siteHost);
  if (!link) return null;
  return (await load([link], readable)).get(`${link.kind}:${link.key}`) ?? null;
}
