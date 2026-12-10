import { auth } from './auth';
import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server';
import { BRAIN_PREFIX, brainHostRoute, brainOrigin, isBrainHost } from './features/brain/lib/host';
import { COMMUNITY_PREFIX, communityHostRoute, isCommunityHost, mainOriginFor } from './features/community/lib/host';
import { teamsEnabled } from './features/tools/teams/lib/enabled';
import { communityEnabled } from './features/community/lib/enabled';
import { NOTES_PREFIX, NOTES_PUBLIC_PATHS, isNotesHost, notesHostRoute, notesOrigin } from './features/notes/host';

/** The main site's origin, for sending old community-host links back to Lenote. */
const mainOrigin = () => (process.env.NEXT_PUBLIC_BASE_URL || 'https://lenote.dev').replace(/\/+$/, '');

const signedIn = auth((request) => {
  let pathname: string;
  try { pathname = decodeURIComponent(request.nextUrl.pathname); }
  catch { return new NextResponse(null, { status: 400 }); }
  // Old local documents must also go through the permission-checked download API.
  if (/^\/uploads\/(files|shared)(\/|$)/i.test(pathname)) {
    return new NextResponse(null, { status: 404 });
  }
  if (notesOrigin() && (pathname === NOTES_PREFIX || pathname.startsWith(`${NOTES_PREFIX}/`))) {
    // Sổ note has its own host: send /notes/... there.
    const raw = request.nextUrl.pathname;
    const to = new URL(raw.slice(NOTES_PREFIX.length) || '/', notesOrigin()!);
    to.search = request.nextUrl.search;
    return NextResponse.redirect(to, 308);
  } else if (isCommunityHost(request.headers.get('host'))) {
    // Cộng đồng is part of Lenote again (lenote.dev/community), no longer a host of its own: an old community.lenote.dev
    // link goes to the same page there ("/x" → /community/x, a Lenote page as it is).
    const route = communityHostRoute(request.nextUrl.pathname);
    const path = route.kind === 'pass' ? request.nextUrl.pathname
      : route.kind === 'redirect' ? `${COMMUNITY_PREFIX}${route.to === '/' ? '' : route.to}` : route.to;
    const proto = request.headers.get('x-forwarded-proto') ?? request.nextUrl.protocol;
    const to = new URL(path, mainOriginFor(request.headers.get('x-forwarded-host') ?? request.headers.get('host'), proto, mainOrigin()));
    to.search = request.nextUrl.search;
    // In dev (community.localhost → localhost) Next turns a redirect to "localhost" back into the request's own host,
    // which would loop: serve the page here instead.
    if (!/^(localhost|127\.|\[::1\])/.test(to.hostname)) return NextResponse.redirect(to, 308);
    if (path !== request.nextUrl.pathname) { const here = request.nextUrl.clone(); here.pathname = path; return NextResponse.rewrite(here); }
  } else if (!communityEnabled() && /^\/(community|admin\/feed)(\/(?!members\/?$)|$)/.test(pathname)) {
    // Cộng đồng is hidden for now (lib/enabled.ts): its pages, and the admin's, answer with the site's 404 page and a 404
    // status (a notFound() in the layout alone would come after the page started streaming with a 200).
    const to = request.nextUrl.clone();
    to.pathname = '/_community-hidden';
    return NextResponse.rewrite(to, { status: 404 });
  } else if (!teamsEnabled() && /^\/(tools|admin)\/teams(\/|$)/.test(pathname)) {
    // Đội AI is hidden for now (features/tools/teams/lib/enabled.ts): a 404, as for Cộng đồng above.
    const to = request.nextUrl.clone();
    to.pathname = '/_teams-hidden';
    return NextResponse.rewrite(to, { status: 404 });
  } else if (/^\/community\/members\/?$/.test(pathname)) {
    // The members list was here for a while, behind a permanent (308) redirect from /authors that browsers remember:
    // serve it here too, not a redirect back to /authors, which would loop for them.
    const to = request.nextUrl.clone();
    to.pathname = '/authors';
    return NextResponse.rewrite(to);
  } else if (brainOrigin() && (pathname === BRAIN_PREFIX || pathname.startsWith(`${BRAIN_PREFIX}/`))) {
    // Brain has its own host: send /brain/... there.
    const raw = request.nextUrl.pathname;
    const to = new URL(raw.slice(BRAIN_PREFIX.length) || '/', brainOrigin()!);
    to.search = request.nextUrl.search;
    return NextResponse.redirect(to, 308);
  }
  const response = NextResponse.next();
  if (/^\/(admin|settings|history|bookmarks|notifications|write|onboarding|login|register|forgot-password|reset-password|search|download|shared|brain)(\/|$)/.test(pathname)) {
    response.headers.set('X-Robots-Tag', pathname === '/search' ? 'noindex, follow' : 'noindex, nofollow');
  }
  return response;
});

/**
 * The hosts of their own (brain.lenote.dev, notes.lenote.dev), routed before the sign-in check: next-auth (`auth`
 * below) hands its handler the request with its address moved to AUTH_URL/NEXTAUTH_URL (https://lenote.dev), so a
 * redirect built from it would leave the host. Their pages check sign-in themselves; their sign-in pages and API pass
 * on to the rest below. The notes host's pages are rewritten to /notes by next.config (notesHostRewrites).
 */
function ownHost(request: NextRequest): NextResponse | null {
  const host = request.headers.get('host');
  if (!isBrainHost(host) && !isNotesHost(host)) return null;
  let pathname: string;
  try { pathname = decodeURIComponent(request.nextUrl.pathname); }
  catch { return new NextResponse(null, { status: 400 }); }
  // brain.lenote.dev: "/x" is served by /brain/x; /brain/x redirects to its short form.
  if (isBrainHost(host)) {
    // Brain is private and not public yet: keep the whole host out of search engines.
    if (pathname === '/robots.txt') {
      return new NextResponse('User-agent: *\nDisallow: /\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow' } });
    }
    const route = brainHostRoute(request.nextUrl.pathname);
    if (route.kind === 'redirect') {
      const to = request.nextUrl.clone();
      to.pathname = route.to;
      return NextResponse.redirect(to, 308);
    }
    if (route.kind === 'rewrite') {
      const to = request.nextUrl.clone();
      to.pathname = route.to;
      const rewritten = NextResponse.rewrite(to);
      rewritten.headers.set('X-Robots-Tag', 'noindex, nofollow');
      return rewritten;
    }
  } else if (isNotesHost(host)) {
    // notes.lenote.dev: "/x" is served by /notes/x; /notes/x redirects to its short form. Private, but for its landing
    // page (NOTES_PUBLIC_PATHS), the one page search engines see, listed in its own sitemap.
    const origin = `${request.headers.get('x-forwarded-proto') ?? 'https'}://${host}`;
    if (pathname === '/robots.txt') {
      const allow = NOTES_PUBLIC_PATHS.map(p => `Allow: ${p === '/' ? '/$' : `${p}$`}`).join('\n');
      return new NextResponse(`User-agent: *\n${allow}\nDisallow: /\n\nSitemap: ${origin}/sitemap.xml\n`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    if (pathname === '/sitemap.xml') {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${origin}/</loc><changefreq>weekly</changefreq><priority>1.0</priority></url></urlset>\n`;
      return new NextResponse(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
    }
    const route = notesHostRoute(request.nextUrl.pathname);
    if (route.kind === 'redirect') {
      // To this same host, as the browser knows it (the request's own address may be another name for this server).
      const proto = request.headers.get('x-forwarded-proto') ?? (/^(localhost|127\.|notes\.localhost)/.test(host ?? '') ? 'http' : 'https');
      const to = new URL(`${route.to}${request.nextUrl.search}`, `${proto}://${host}`);
      return NextResponse.redirect(to, 308);
    }
    if (route.kind === 'rewrite') {
      // Served from /notes by next.config's rewrites (notesHostRewrites), which keep it on this server.
      const next = NextResponse.next();
      if (!NOTES_PUBLIC_PATHS.includes(pathname)) next.headers.set('X-Robots-Tag', 'noindex, nofollow');
      return next;
    }
  }
  return null;
}

export default function proxy(request: NextRequest, event: NextFetchEvent) {
  // next-auth types its handler as a route's; as the proxy, Next calls it with the request and this event.
  return ownHost(request) ?? signedIn(request, event as unknown as Parameters<typeof signedIn>[1]);
}

export const config = {
  // Bỏ qua static files và _next internals
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
};
