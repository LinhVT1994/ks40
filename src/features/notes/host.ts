/*
 * Sổ note on its own host (notes.lenote.dev), an app apart from the Lenote site, as Brain is. Pure and edge-safe:
 * used by the proxy, auth, pages and the browser.
 *
 * The pages live at /notes/* in the app. On the notes host the proxy rewrites "/x" to "/notes/x", so
 * notes.lenote.dev/board serves /notes/board. On the main host /notes keeps working, and when NEXT_PUBLIC_NOTES_URL
 * is set it redirects to the notes host instead.
 *
 * NEXT_PUBLIC_NOTES_URL  e.g. https://notes.lenote.dev  (unset: Sổ note stays at /notes on the main site)
 * AUTH_COOKIE_DOMAIN     e.g. .lenote.dev  (one sign-in for lenote.dev and notes.lenote.dev)
 */

export const NOTES_PREFIX = '/notes';

/** The configured notes origin, or null when Sổ note is not on its own host. */
export function notesOrigin(raw = process.env.NEXT_PUBLIC_NOTES_URL): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.origin : null;
  } catch {
    return null;
  }
}

/** Whether a Host header names the notes host: the configured one, or any "notes." host (notes.localhost in dev). */
export function isNotesHost(host: string | null | undefined, origin = notesOrigin()): boolean {
  if (!host) return false;
  const h = host.toLowerCase().replace(/:\d+$/, '');
  if (origin && new URL(origin).hostname === h) return true;
  return h.startsWith('notes.');
}

/** Paths on the notes host that belong to the main app: sign-in pages, the API, Next's own files. */
const PASS_KEYS = ['login', 'register', 'forgot-password', 'reset-password', 'onboarding', 'oauth', 'api', '_next'];
const PASS_THROUGH = new RegExp(`^/(${PASS_KEYS.join('|')})(/|$)`);

/**
 * The rewrites that serve the notes host from /notes (next.config's, before the app's files). They are done there,
 * not by the proxy: a rewrite from the proxy is served here only when its address keeps the server's own origin,
 * which behind next-auth (moved to NEXTAUTH_URL) and a process listening on another name it does not; it would be
 * fetched over the internet instead. "/x" → "/notes/x", but not the pages above, files, or /notes itself (which the
 * proxy sends to its short form).
 */
/** Set in a browser that has used the notebook without an account (its notes are kept there): its home is the notebook. */
export const GUEST_COOKIE = 'notes-guest';
export function markGuest() {
  if (typeof document === 'undefined' || document.cookie.includes(`${GUEST_COOKIE}=`)) return;
  document.cookie = `${GUEST_COOKIE}=1; path=/; max-age=${400 * 86400}; samesite=lax`;
}

const SESSION_COOKIES = ['authjs.session-token', '__Secure-authjs.session-token', 'lenote.session-token', '__Secure-lenote.session-token', GUEST_COOKIE];

/** The notes host's pages search engines may see: its home (the landing page to a visitor) and the landing page. */
export const NOTES_PUBLIC_PATHS = ['/', '/welcome'];

export function notesHostRewrites() {
  const has = [{ type: 'host' as const, value: 'notes\\..*' }];
  // Without a session cookie (any of the names it may have: shared or not, secure or not) and to a browser that has
  // never used the notebook, the home is the landing page.
  const missing = SESSION_COOKIES.map(key => ({ type: 'cookie' as const, key }));
  return [
    { source: '/', has, missing, destination: `${NOTES_PREFIX}/welcome` },
    { source: '/', has, destination: NOTES_PREFIX },
    { source: `/:path((?!(?:${[...PASS_KEYS, 'notes'].join('|')})(?:/|$))(?!.*\\.[^/]+$).+)`, has, destination: `${NOTES_PREFIX}/:path` },
  ];
}

/** What the proxy does with a request on the notes host: leave it, rewrite it under /notes, or shorten a /notes URL. */
export function notesHostRoute(pathname: string): { kind: 'pass' } | { kind: 'rewrite'; to: string } | { kind: 'redirect'; to: string } {
  if (PASS_THROUGH.test(pathname)) return { kind: 'pass' };
  if (/\/[^/]*\.[^/]+$/.test(pathname)) return { kind: 'pass' };
  if (pathname === NOTES_PREFIX || pathname.startsWith(`${NOTES_PREFIX}/`)) {
    return { kind: 'redirect', to: pathname.slice(NOTES_PREFIX.length) || '/' };
  }
  return { kind: 'rewrite', to: pathname === '/' ? NOTES_PREFIX : `${NOTES_PREFIX}${pathname}` };
}

/** The base the notebook's own links start with: "" on its host, "/notes" on the main site. */
export const notesBase = (onNotesHost: boolean) => (onNotesHost ? '' : NOTES_PREFIX);

/** A notebook link ("/", "/board", "/?kind=note") under a base from notesBase. */
export function notesHref(base: string, path = '/'): string {
  const p = path.startsWith('/') ? path : `/${path}`;
  if (!base) return p;
  return p === '/' ? base : p.startsWith('/?') ? `${base}${p.slice(1)}` : `${base}${p}`;
}

/**
 * The address a page is known by, whichever host shows it: on the notes host "/board" is "/notes/board". Sticky
 * notes are kept under it, so a note stuck on the board is the same note on either host.
 */
export function canonicalPath(pathname: string, onNotesHost: boolean): string {
  if (!onNotesHost) return pathname;
  return pathname === '/' ? NOTES_PREFIX : `${NOTES_PREFIX}${pathname}`;
}

/** Whether the browser is on the notes host. */
export const browserOnNotesHost = () => typeof window !== 'undefined' && isNotesHost(window.location.host);

/** The link to Sổ note from the Lenote site (menus): the notes host when configured, else /notes. */
export function notesEntryUrl(origin = notesOrigin()): string {
  return origin ? `${origin}/` : NOTES_PREFIX;
}

/**
 * Where a page path kept with a note ("/article/…", "/notes/board") leads from inside the notebook: a notebook page
 * stays in it, any other page is on the Lenote site (`site`: its origin on the notes host, "" on the site).
 */
export function pageHref(path: string, base: string, site: string): string {
  if (path === NOTES_PREFIX || path.startsWith(`${NOTES_PREFIX}/`) || path.startsWith(`${NOTES_PREFIX}?`)) {
    return notesHref(base, path.slice(NOTES_PREFIX.length) || '/');
  }
  return `${site}${path}`;
}
