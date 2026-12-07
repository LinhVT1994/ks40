/*
 * Lenote links in a post: an article, a glossary term, a prompt, a product or another community post, written as a
 * full URL (https://lenote.dev/article/x, http://localhost:3000/article/x) or a path (/article/x). The first one in a
 * post shows as a preview card under it (server/link-preview.ts). Pure, for the server and the browser alike.
 */

export type LenoteLinkKind = 'article' | 'glossary' | 'prompt' | 'product' | 'post';
export type LenoteLink = { kind: LenoteLinkKind; key: string; path: string };

/** Hosts that are Lenote: the site, its dev host, and a local dev server. */
const LENOTE_HOST = /^(?:www\.|dev\.)?lenote\.dev$|^localhost$|^127\.0\.0\.1$/;

const ROUTES: [RegExp, LenoteLinkKind][] = [
  [/^\/article\/([a-z0-9][a-z0-9-]*)\/?$/i, 'article'],
  [/^\/glossary\/([a-z0-9][a-z0-9-]*)\/?$/i, 'glossary'],
  [/^\/tools\/prompts\/([a-z0-9][a-z0-9-]*)\/?$/i, 'prompt'],
  [/^\/shop\/([a-z0-9][a-z0-9-]*)\/?$/i, 'product'],
  [/^\/community\/post\/([a-z0-9]+)\/?$/i, 'post'],
];

/** The path of a Lenote URL ("/article/x"), or null when it points elsewhere. `siteHost` adds the deployment's own host. */
export function lenotePath(href: string, siteHost?: string): string | null {
  if (href.startsWith('/') && !href.startsWith('//')) return href;
  try {
    const u = new URL(href);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (!LENOTE_HOST.test(u.hostname) && u.hostname !== siteHost) return null;
    return `${u.pathname}${u.search}${u.hash}`;
  } catch {
    return null;
  }
}

/** What a Lenote path shows, if it is a page that has a preview. */
export function lenoteLink(href: string, siteHost?: string): LenoteLink | null {
  const path = lenotePath(href, siteHost);
  if (!path) return null;
  const bare = path.replace(/[?#].*$/, '');
  for (const [re, kind] of ROUTES) {
    const m = re.exec(bare);
    if (m) return { kind, key: m[1], path: bare.replace(/\/$/, '') };
  }
  return null;
}

/** A post without the Lenote link at its very end, when that link (`path`) shows as the post's card: a feed shows the card alone. */
export function withoutTrailingLink(content: string, path: string | null | undefined): string {
  if (!path) return content;
  return content.replace(/\s*<?(https?:\/\/\S+?)>?\s*$/, (all, u: string) => (lenoteLink(u)?.path === path ? '' : all));
}

/** The first Lenote link with a preview in a post's Markdown: a bare URL, a [text](url) link, or a path in one. */
export function firstLenoteLink(content: string, siteHost?: string): LenoteLink | null {
  for (const m of content.matchAll(/\]\(([^)\s]+)\)|(https?:\/\/[^\s<>()[\]]+)/g)) {
    const link = lenoteLink((m[1] ?? m[2]).replace(/[.,;:!?'"]+$/, ''), siteHost);
    if (link) return link;
  }
  return null;
}
