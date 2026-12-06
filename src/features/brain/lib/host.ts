/*
 * Lenote Brain on its own host (brain.lenote.dev). Pure and edge-safe: used by the proxy, auth and pages.
 *
 * The pages live at /brain/* in the app. On the Brain host the proxy rewrites "/x" to "/brain/x", so
 * brain.lenote.dev/<project> serves /brain/<project>. On the main host /brain keeps working, and when
 * NEXT_PUBLIC_BRAIN_URL is set it redirects to the Brain host instead.
 *
 * NEXT_PUBLIC_BRAIN_URL  e.g. https://brain.lenote.dev  (unset: Brain stays at /brain on the main site)
 * AUTH_COOKIE_DOMAIN     e.g. .lenote.dev  (one sign-in for lenote.dev and brain.lenote.dev)
 */

export const BRAIN_PREFIX = '/brain';

/** The configured Brain origin, or null when Brain is not on its own host. */
export function brainOrigin(raw = process.env.NEXT_PUBLIC_BRAIN_URL): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.origin : null;
  } catch {
    return null;
  }
}

/** Whether a Host header names the Brain host: the configured one, or any "brain." host (brain.localhost in dev). */
export function isBrainHost(host: string | null | undefined, origin = brainOrigin()): boolean {
  if (!host) return false;
  const h = host.toLowerCase().replace(/:\d+$/, '');
  if (origin && new URL(origin).hostname === h) return true;
  return h.startsWith('brain.');
}

/** Paths on the Brain host that belong to the main app, not to Brain: sign-in pages stay where they are. */
const PASS_THROUGH = /^\/(login|register|forgot-password|reset-password|onboarding|oauth)(\/|$)/;

/**
 * What the proxy does with a request on the Brain host: leave it, rewrite it under /brain, or redirect
 * a /brain/... URL to its short form. Files (a dot in the last segment) are left alone.
 */
export function brainHostRoute(pathname: string): { kind: 'pass' } | { kind: 'rewrite'; to: string } | { kind: 'redirect'; to: string } {
  if (PASS_THROUGH.test(pathname)) return { kind: 'pass' };
  if (/\/[^/]*\.[^/]+$/.test(pathname)) return { kind: 'pass' };
  if (pathname === BRAIN_PREFIX || pathname.startsWith(`${BRAIN_PREFIX}/`)) {
    return { kind: 'redirect', to: pathname.slice(BRAIN_PREFIX.length) || '/' };
  }
  return { kind: 'rewrite', to: pathname === '/' ? BRAIN_PREFIX : `${BRAIN_PREFIX}${pathname}` };
}

/** Where a Brain page links to `path` ("/" or "/<project>…"): short on the Brain host, under /brain elsewhere. */
export function brainPath(onBrainHost: boolean, path = '/'): string {
  const p = path.startsWith('/') ? path : `/${path}`;
  if (onBrainHost) return p;
  return p === '/' ? BRAIN_PREFIX : `${BRAIN_PREFIX}${p}`;
}

/** The link to Brain from the main site (menus): the Brain host when configured, else /brain. */
/**
 * Whether the site links to Brain for this user. Brain is not public yet: only admins see the links, unless
 * NEXT_PUBLIC_BRAIN_PUBLIC=1. The pages and the API still work for anyone who has the address (tools use them).
 */
export function showBrainLink(role: string | null | undefined, open = process.env.NEXT_PUBLIC_BRAIN_PUBLIC === '1'): boolean {
  return open || role === 'ADMIN';
}

export function brainEntryUrl(origin = brainOrigin()): string {
  return origin ? `${origin}/` : BRAIN_PREFIX;
}

/**
 * Whether next-auth may send the user to `url` after signing in: the site itself, or the Brain host.
 * Anything else falls back to the site, so a crafted callbackUrl cannot redirect elsewhere.
 */
export function allowedRedirect(url: string, baseUrl: string, origin = brainOrigin()): string {
  if (url.startsWith('/') && !url.startsWith('//')) return `${baseUrl}${url}`;
  try {
    const u = new URL(url);
    if (u.origin === new URL(baseUrl).origin) return url;
    if (origin && u.origin === origin) return url;
  } catch { /* not a URL */ }
  return baseUrl;
}
