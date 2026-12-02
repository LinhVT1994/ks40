import { NextResponse, type NextRequest } from 'next/server';
import { db } from '@/lib/db';
import { allowApiRequest } from '@/lib/rate-limit';
import { CORS } from '@/features/mcp/server/http';
import { parseRegistration } from '@/features/mcp/lib/oauth';

/** RFC 7591 dynamic client registration, so MCP clients can sign in without being set up by hand. */
export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  if (!(await allowApiRequest('oauth-register', ip, 20, 3600_000))) {
    return NextResponse.json({ error: 'invalid_request', error_description: 'Too many registrations' }, { status: 429, headers: CORS });
  }
  let body: unknown;
  try { body = await req.json(); } catch { body = null; }
  const r = parseRegistration(body);
  if (!r.ok) return NextResponse.json({ error: 'invalid_client_metadata', error_description: r.error }, { status: 400, headers: CORS });
  const client = await db.oAuthClient.create({ data: { name: r.name, redirectUris: r.redirectUris } });
  return NextResponse.json({
    client_id: client.id,
    client_id_issued_at: Math.floor(client.createdAt.getTime() / 1000),
    client_name: client.name,
    redirect_uris: client.redirectUris,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
  }, { status: 201, headers: { ...CORS, 'Cache-Control': 'no-store' } });
}
export const OPTIONS = () => new NextResponse(null, { status: 204, headers: CORS });
