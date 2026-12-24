import { NextResponse, type NextRequest } from 'next/server';
import { allowApiRequest } from '@/lib/rate-limit';
import { bearerToken } from '@/features/mcp/lib/keys';
import { publicOrigin, userInfo } from '@/features/mcp/server/oauth';

/*
 * Who signed in, for a login client (Lenote's own apps, e.g. Cộng đồng) holding a login token from /api/oauth/token.
 * Called server to server, so no CORS. Claim names follow OpenID Connect's UserInfo response.
 */
async function handle(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  if (!(await allowApiRequest('oauth-userinfo', ip, 120, 60_000))) {
    return NextResponse.json({ error: 'invalid_request', error_description: 'Too many requests' }, { status: 429 });
  }
  const token = bearerToken(req.headers.get('authorization'));
  const info = token ? await userInfo(token, publicOrigin(req)) : null;
  if (!info) {
    return NextResponse.json({ error: 'invalid_token' }, {
      status: 401, headers: { 'WWW-Authenticate': 'Bearer error="invalid_token"', 'Cache-Control': 'no-store' },
    });
  }
  return NextResponse.json(info, { headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache' } });
}

export const GET = handle;
export const POST = handle;
