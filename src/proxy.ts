import { auth } from './auth';
import { NextResponse } from 'next/server';
import { BRAIN_PREFIX, brainHostRoute, brainOrigin, isBrainHost } from './features/brain/lib/host';

export default auth((request) => {
  let pathname: string;
  try { pathname = decodeURIComponent(request.nextUrl.pathname); }
  catch { return new NextResponse(null, { status: 400 }); }
  // Old local documents must also go through the permission-checked download API.
  if (/^\/uploads\/(files|shared)(\/|$)/i.test(pathname)) {
    return new NextResponse(null, { status: 404 });
  }
  // brain.lenote.dev: "/x" is served by /brain/x; /brain/x redirects to its short form.
  if (isBrainHost(request.headers.get('host'))) {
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

export const config = {
  // Bỏ qua static files và _next internals
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
};
