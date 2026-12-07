/*
 * Cộng đồng is part of Lenote: its pages are lenote.dev/community/*, in the site's own frame. It had its own host
 * (community.lenote.dev) for a while; the proxy now sends that host's links back here, and these helpers, pure and
 * edge-safe, tell it where: communityHostRoute reads an old link's path the way that host served it ("/x" was
 * /community/x, a Lenote page was itself), mainOriginFor finds the main site beside it.
 *
 * NEXT_PUBLIC_COMMUNITY_URL  e.g. https://community.lenote.dev  (the old host, still accepted as a sign-in callback)
 */

export const COMMUNITY_PREFIX = '/community';

/** Where Lenote's menus open Cộng đồng. */
export function communityEntryUrl(): string {
  return COMMUNITY_PREFIX;
}

/** The old community host's origin (NEXT_PUBLIC_COMMUNITY_URL), or null when none is configured. */
export function communityOrigin(raw = process.env.NEXT_PUBLIC_COMMUNITY_URL): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.origin : null;
  } catch {
    return null;
  }
}

/** Whether a Host header names the community host: the configured one, or any "community." host (community.localhost in dev). */
export function isCommunityHost(host: string | null | undefined, origin = communityOrigin()): boolean {
  if (!host) return false;
  const h = host.toLowerCase().replace(/:\d+$/, '');
  if (origin && new URL(origin).hostname === h) return true;
  return h.startsWith('community.');
}

/**
 * The main site seen from a community host: the same address without "community." (community.lenote.dev → lenote.dev,
 * community.localhost:3000 → localhost:3000), so its links stay on the deployment serving them. Another host: `fallback`.
 */
export function mainOriginFor(host: string | null | undefined, proto: string | null | undefined, fallback: string): string {
  const h = host?.toLowerCase().trim();
  if (h?.startsWith('community.') && h.length > 'community.'.length) {
    const p = (proto?.split(',')[0].trim() || (/^community\.localhost(:|$)/.test(h) ? 'http' : 'https')).replace(/:$/, '');
    return `${p}://${h.slice('community.'.length)}`;
  }
  return fallback.replace(/\/+$/, '');
}

/** Paths served on the community host as they are: signing in, and the shared app machinery. */
const PASS_THROUGH = /^\/(login|register|forgot-password|reset-password|onboarding|oauth|embed|og|dev)(\/|$)/;

/**
 * The main site's own top-level pages. On the community host they belong to Lenote, not to a channel, so they
 * redirect there; a channel or group can never take one of these as its slug (RESERVED_FEED_SLUGS).
 */
export const MAIN_SITE_ROUTES = new Set([
  'admin', 'analytics', 'article', 'authors', 'bookmarks', 'books', 'brain', 'cart', 'consultations', 'download',
  'earnings', 'explore', 'feed', 'glossary', 'history', 'mcp', 'notifications', 'orders', 'privacy', 'profile', 'search',
  'settings', 'shared', 'shop', 'shorts', 'studio', 'terms', 'tools', 'topic', 'topics', 'write',
]);

/** The community's own pages, after the prefix: the feed, a channel or group, a post, an invite, my posts. */
const COMMUNITY_PAGE = /^\/(?:|me|post\/[^/]+|join\/[^/]+|[a-z0-9][a-z0-9-]*)\/?$/;

export type CommunityRoute =
  | { kind: 'pass' }
  | { kind: 'rewrite'; to: string }
  | { kind: 'redirect'; to: string }
  | { kind: 'main'; to: string };

/**
 * What the proxy does with a request on the community host: leave it; rewrite it under /community; redirect a
 * /community/... URL to its short form; or send a Lenote page ("main") to the main site. Files are left alone.
 */
export function communityHostRoute(pathname: string): CommunityRoute {
  if (PASS_THROUGH.test(pathname)) return { kind: 'pass' };
  if (/\/[^/]*\.[^/]+$/.test(pathname)) return { kind: 'pass' };
  if (pathname === COMMUNITY_PREFIX || pathname.startsWith(`${COMMUNITY_PREFIX}/`)) {
    return { kind: 'redirect', to: pathname.slice(COMMUNITY_PREFIX.length) || '/' };
  }
  const first = pathname.split('/')[1] ?? '';
  // The members are Lenote's (lenote.dev/authors), not the community's.
  if (first === 'members') return { kind: 'main', to: '/authors' };
  if (!MAIN_SITE_ROUTES.has(first) && COMMUNITY_PAGE.test(pathname)) {
    return { kind: 'rewrite', to: pathname === '/' ? COMMUNITY_PREFIX : `${COMMUNITY_PREFIX}${pathname.replace(/\/$/, '')}` };
  }
  return { kind: 'main', to: pathname };
}

/** The public address of a community page (canonical links, sitemap, MCP, emails): "/post/a" → https://lenote.dev/community/post/a. */
export function communityUrl(path: string, siteUrl: string): string {
  const p = path.startsWith('/') ? path : `/${path}`;
  return `${siteUrl.replace(/\/$/, '')}${COMMUNITY_PREFIX}${p === '/' ? '' : p}`;
}
