import { NextResponse, type NextRequest } from 'next/server';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { allowApiRequest } from '@/lib/rate-limit';
import { sourceOf } from '@/lib/traffic-source';

// Page-view beacon from PageViewTracker. Stores the path, a random per-browser id, the referring
// host and a device class; never the IP or the full user agent.

const BOT_RE = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|pingdom|monitor/i;
const VISITOR_RE = /^[a-z0-9-]{8,64}$/i;
// Areas that are not part of the public site, or that would only measure ourselves.
const SKIP_RE = /^\/(admin|api|_next|write|studio)(\/|$)/;

function deviceOf(ua: string) {
  if (/ipad|tablet|(android(?!.*mobile))/i.test(ua)) return 'tablet';
  if (/mobi|iphone|ipod|android/i.test(ua)) return 'mobile';
  return 'desktop';
}

function referrerHost(raw: unknown, ownHost: string | null) {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const host = new URL(raw).hostname.replace(/^www\./, '');
    // Internal navigation is not a referral.
    if (!host || (ownHost && host === ownHost.replace(/^www\./, '').split(':')[0])) return null;
    return host.slice(0, 120);
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const ua = req.headers.get('user-agent') ?? '';
  if (!ua || BOT_RE.test(ua)) return new NextResponse(null, { status: 204 });

  let body: {
    path?: unknown; visitorId?: unknown; entry?: unknown; referrer?: unknown;
    tag?: unknown; fbclid?: unknown; ttclid?: unknown; gclid?: unknown;
  };
  try {
    body = JSON.parse(await req.text());
  } catch {
    return new NextResponse(null, { status: 400 });
  }

  const path = typeof body.path === 'string' ? body.path.split('?')[0].split('#')[0].slice(0, 300) : '';
  const visitorId = typeof body.visitorId === 'string' ? body.visitorId : '';
  if (!path.startsWith('/') || SKIP_RE.test(path) || !VISITOR_RE.test(visitorId)) {
    return new NextResponse(null, { status: 204 });
  }

  // A normal reader sends a handful of views a minute; this only stops scripted floods.
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
  if (!(await allowApiRequest('track', `${ip}:${visitorId}`, 120, 10 * 60_000))) {
    return new NextResponse(null, { status: 429 });
  }

  // Only the page a visit starts on gets a source; later pages are internal navigation.
  const source = body.entry === true
    ? sourceOf({
        tag: typeof body.tag === 'string' ? body.tag.slice(0, 80) : null,
        clickIds: { fbclid: body.fbclid === true, ttclid: body.ttclid === true, gclid: body.gclid === true },
        userAgent: ua,
        referrerHost: referrerHost(body.referrer, req.headers.get('host')),
      })
    : null;

  const session = await auth().catch(() => null);
  await db.pageView.create({
    data: {
      path,
      visitorId,
      userId: session?.user?.id ?? null,
      referrer: source,
      device: deviceOf(ua),
    },
  }).catch(() => {});

  return new NextResponse(null, { status: 204 });
}
