import 'server-only';

import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { logger } from '@/lib/logger';
import { BrainError } from './store';

/*
 * Routes the Brain site itself calls (uploads, downloads): signed in with the Lenote session cookie,
 * not a bearer token. They live under /api so the proxy does not buffer (and cap) their bodies.
 */

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

/** Writes must come from a page on this same host (cookies alone are not enough: CSRF). */
function sameOrigin(req: Request) {
  const origin = req.headers.get('origin');
  if (!origin) return false;
  try { return new URL(origin).host === req.headers.get('host'); } catch { return false; }
}

export function siteRoute<P>(handler: (req: Request, userId: string, params: P) => Promise<Response>, { write = false } = {}) {
  return async (req: Request, ctx: { params: Promise<P> }) => {
    const session = await auth();
    if (!session?.user?.id) return json({ error: 'unauthorized', message: 'Bạn cần đăng nhập lại' }, 401);
    if (write && !sameOrigin(req)) return json({ error: 'forbidden', message: 'Yêu cầu không hợp lệ' }, 403);
    try {
      return await handler(req, session.user.id, await ctx.params);
    } catch (e) {
      if (e instanceof BrainError) return json({ error: e.code, message: e.status === 404 ? 'Không tìm thấy, có thể đã bị xoá' : e.message }, e.status);
      logger.error({ err: e, path: new URL(req.url).pathname }, 'brain site route failed');
      return json({ error: 'server_error', message: 'Có lỗi phía máy chủ, thử lại sau' }, 500);
    }
  };
}

export { json as siteJson };
