import { SITE_URL } from '@/lib/seo';

export const articleUrl = (slug: string) => `${SITE_URL}/article/${encodeURIComponent(slug)}`;
export const glossaryUrl = (slug: string) => `${SITE_URL}/glossary/${encodeURIComponent(slug)}`;
export const productUrl = (slug: string) => `${SITE_URL}/shop/${encodeURIComponent(slug)}`;
export const profileUrl = (u: { username: string | null; id: string }) => `${SITE_URL}/@${encodeURIComponent(u.username || u.id)}`;
export const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : '');
export const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);
