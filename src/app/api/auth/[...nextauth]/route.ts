import { NextRequest } from 'next/server';
import { handlers } from '@/auth';

/**
 * While developing, Next builds req.url from the local server (localhost:3000) even when the request came
 * through a tunnel (e.g. trycloudflare), so Auth.js would send sign-in redirects to localhost. Rebuild the
 * URL from the forwarded host so they stay on the address the browser used. Production is left as is.
 */
const publicHost = (handler: (req: NextRequest) => Promise<Response>) => (req: NextRequest) => {
  const host = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  if (process.env.NODE_ENV === 'production' || !host) return handler(req);
  const { pathname, search, protocol } = new URL(req.url);
  const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || protocol.replace(':', '');
  return handler(new NextRequest(`${proto}://${host}${pathname}${search}`, req));
};

export const GET = publicHost(handlers.GET);
export const POST = publicHost(handlers.POST);
