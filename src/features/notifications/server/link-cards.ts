import 'server-only';

import { SITE_URL, ogCardUrl } from '@/lib/seo';
import { fetchLinkCard, previewableUrl } from '@/lib/link-preview';
import { readableSpaces } from '@/features/community/server/community';
import { previewOf } from '@/features/community/server/link-preview';
import { lenoteLink } from '@/features/community/lib/links';
import { cardLinks, type EmailCard } from '../lib/link-cards';

const siteHost = new URL(SITE_URL).hostname;
const absolute = (path: string) => (path.startsWith('/') ? SITE_URL + path : path);

/** A Lenote page, from Lenote's own data. An email goes to many people: only what anyone may see gets a card. */
async function lenoteCard(url: string): Promise<EmailCard | null> {
  const p = await previewOf(url, readableSpaces(null));
  if (!p) return null;
  const image = p.image
    ?? (p.kind === 'product' ? `/og${p.href.replace('/shop/', '/product/')}` : ogCardUrl({ title: p.title, topic: p.label, desc: p.description ?? undefined }));
  return { url: absolute(p.href), title: p.title, description: p.description ?? undefined, image: absolute(image), site: p.meta ?? p.label };
}

async function webCard(address: string): Promise<EmailCard | null> {
  const url = previewableUrl(address);
  return url && { ...await fetchLinkCard(url), site: url.hostname.replace(/^www\./, '') };
}

/*
 * Pages of other sites already read. The preview asks again at every pause in the typing, and the email that is
 * sent should carry the card that was seen. A page that could not be read is tried again after a minute.
 */
const cache = new Map<string, { until: number; card: Promise<EmailCard | null> }>();
const KEEP_MS = 60 * 60_000, RETRY_MS = 60_000, CACHE_MAX = 200;

function cachedWebCard(url: string): Promise<EmailCard | null> {
  const known = cache.get(url);
  if (known && known.until > Date.now()) return known.card;
  const entry = { until: Date.now() + KEEP_MS, card: Promise.resolve<EmailCard | null>(null) };
  entry.card = webCard(url).catch(() => { entry.until = Date.now() + RETRY_MS; return null; });
  cache.delete(url);
  cache.set(url, entry);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
  return entry.card;
}

/** The cards of the links standing alone on a line, by the address as written. One that cannot be read has none. */
export async function emailCards(content: string): Promise<Record<string, EmailCard>> {
  const found = await Promise.all(cardLinks(content).slice(0, 12).map(async url => {
    const card = lenoteLink(url, siteHost) ? await lenoteCard(url) : await cachedWebCard(absolute(url));
    return card ? [[url, card] as const] : [];
  }));
  return Object.fromEntries(found.flat());
}
