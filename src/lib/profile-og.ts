import { createHash } from 'node:crypto';
import type { Metadata } from 'next';
import { SITE_NAME, SITE_URL } from '@/lib/seo';
import { BRAND_LOGO_VERSION } from '@/lib/brand';

export type ProfileCardData = { id: string; name: string | null; username: string | null; bio: string | null; image: string | null; coverImage?: string | null };

export function cardText(value: string | null, fallback: string, limit: number) {
  const text = (value || fallback).normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() || fallback;
  const chars = Array.from(text);
  return chars.length > limit ? chars.slice(0, limit - 1).join('').trimEnd() + '…' : text;
}

export function profileInitials(name: string) {
  const words = name.trim().split(/\s+/);
  return [words[0], ...(words.length > 1 ? [words.at(-1)!] : [])].map(word => Array.from(word)[0]).join('').toLocaleUpperCase('vi');
}

/** The three topics a person writes about most, from their published articles. */
export function topTopics(articles: { topic: { label: string } }[], n = 3) {
  const count = new Map<string, number>();
  for (const a of articles) count.set(a.topic.label, (count.get(a.topic.label) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]).slice(0, n).map(([label]) => label);
}

export type ProfileSeoStats = { articles?: number; products?: number; followers?: number; topics?: string[] };

/** Title, description and share image for a public profile. Profiles with nothing published stay out of search results. */
export function profileMetadata(user: ProfileCardData & { _count?: { articles?: number; products?: number; followers?: number } }, extra: { topics?: string[] } = {}): Metadata {
  const name = cardText(user.name, 'Thành viên Lenote', 80);
  const articles = user._count?.articles ?? 0;
  const products = user._count?.products ?? 0;
  const topics = (extra.topics ?? []).slice(0, 3);
  const handle = user.username ? `@${user.username}` : null;
  const work = [articles > 0 && `${articles} bài viết`, products > 0 && `${products} sản phẩm`].filter(Boolean).join(', ');
  const about = topics.length ? ` về ${topics.join(', ')}` : '';
  const fallback = work
    ? `${name}${handle ? ` (${handle})` : ''} trên ${SITE_NAME}: ${work}${about}. Theo dõi để đọc bài mới nhất.`
    : `Trang cá nhân của ${name} trên ${SITE_NAME}.`;
  // A bio says who the person is; the counts and topics tell searchers what they'll find.
  const description = cardText(user.bio ? `${user.bio.trim().replace(/[.。]?$/, '.')} ${work ? `${work}${about} trên ${SITE_NAME}.` : ''}` : fallback, fallback, 160);
  const title = handle ? `${name} (${handle})` : name;
  const url = `${SITE_URL}/@${encodeURIComponent(user.username || user.id)}`;
  // Changes to public profile fields give social crawlers a fresh image URL.
  const version = createHash('sha256').update(JSON.stringify([BRAND_LOGO_VERSION, user.name, user.username, user.bio, user.image, user.coverImage ?? null, articles, products, topics])).digest('hex').slice(0, 12);
  const image = { url: `${SITE_URL}/og/profile/${encodeURIComponent(user.id)}?v=${version}`, width: 1200, height: 630, type: 'image/png', alt: `${name} trên ${SITE_NAME}` };
  const hasContent = articles > 0 || products > 0;
  return {
    title, description, alternates: { canonical: url },
    keywords: [name, ...(user.username ? [user.username] : []), ...topics, SITE_NAME],
    robots: hasContent ? undefined : { index: false, follow: true },
    openGraph: {
      title: `${title} | ${SITE_NAME}`, description, type: 'profile', url, siteName: SITE_NAME, locale: 'vi_VN', images: [image],
      ...(user.username && { username: user.username }),
    },
    twitter: { card: 'summary_large_image', title: `${title} | ${SITE_NAME}`, description, images: [{ url: image.url, alt: image.alt }] },
  };
}
