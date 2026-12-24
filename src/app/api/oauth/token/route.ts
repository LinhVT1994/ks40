import { NextResponse, type NextRequest } from 'next/server';
import { allowApiRequest } from '@/lib/rate-limit';
import { CORS } from '@/features/mcp/server/http';
import { exchangeCode, refreshTokens } from '@/features/mcp/server/oauth';
import { clientCredentials } from '@/features/mcp/lib/oauth';

const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { ...CORS, 'Cache-Control': 'no-store', Pragma: 'no-cache' } });

/** Trade an authorization code (with its PKCE verifier) or a refresh token for tokens. */
export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  if (!(await allowApiRequest('oauth-token', ip, 60, 60_000))) return reply({ error: 'invalid_request', error_description: 'Too many requests' }, 429);

  let p: Record<string, string | undefined> = {};
  const type = req.headers.get('content-type') ?? '';
  try {
    if (type.includes('application/json')) {
      const j = await req.json();
      if (j && typeof j === 'object') p = Object.fromEntries(Object.entries(j).filter(([, v]) => typeof v === 'string')) as Record<string, string>;
    } else {
      p = Object.fromEntries(new URLSearchParams(await req.text()));
    }
  } catch {
    return reply({ error: 'invalid_request', error_description: 'Malformed body' }, 400);
  }

  // A login client sends its secret, as HTTP Basic or in the body.
  const cred = clientCredentials(req.headers.get('authorization'), p);
  if (!cred.ok) return reply({ error: 'invalid_client', error_description: 'Malformed client credentials' }, 401);
  p = { ...p, client_id: cred.clientId, client_secret: cred.clientSecret };

  const result = p.grant_type === 'authorization_code' ? await exchangeCode(p)
    : p.grant_type === 'refresh_token' ? await refreshTokens(p)
    : { error: 'unsupported_grant_type' as const, error_description: 'Use authorization_code or refresh_token' };
  return 'error' in result ? reply(result, result.error === 'invalid_client' ? 401 : 400) : reply(result);
}
export const OPTIONS = () => new NextResponse(null, { status: 204, headers: CORS });
