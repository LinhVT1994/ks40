import { logger } from '@/lib/logger';
import { SITE_URL } from '@/lib/seo';
import { readClick, recordClick } from '@/features/notifications/server/email-clicks';

const log = logger.child({ module: 'api/email/click' });
/** Link checkers and previewers open links too; these say so. */
const BOT = /bot|crawl|spider|preview|scan|headless|monitor|python|curl|wget|facebookexternalhit/i;

const go = (url: string) => new Response(null, { status: 302, headers: { Location: new URL(url).href, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });

/** A link of a broadcast email: noted, then on to the page. Counting never keeps the reader from getting there. */
export async function GET(request: Request) {
  const click = readClick(new URL(request.url).searchParams);
  if (!click) return go(`${SITE_URL}/`);
  const agent = request.headers.get('user-agent');
  if (agent && !BOT.test(agent)) await recordClick(click).catch(err => log.error({ err }, 'Click not recorded'));
  return go(click.url);
}

/** Asked by mail scanners checking the link: no click. Written out, or Next would answer with GET. */
export function HEAD(request: Request) {
  return go(readClick(new URL(request.url).searchParams)?.url ?? `${SITE_URL}/`);
}
