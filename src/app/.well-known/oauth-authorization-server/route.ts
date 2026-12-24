import { NextResponse, type NextRequest } from 'next/server';
import { CORS } from '@/features/mcp/server/http';
import { publicOrigin } from '@/features/mcp/server/oauth';
import { LOGIN_SCOPES, SCOPES } from '@/features/mcp/lib/oauth';

/** RFC 8414 metadata: Lenote as the OAuth server for MCP clients, and for Lenote's own apps signing people in. */
export function GET(req: NextRequest) {
  const origin = publicOrigin(req);
  return NextResponse.json({
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/api/oauth/token`,
    registration_endpoint: `${origin}/api/oauth/register`,
    userinfo_endpoint: `${origin}/api/oauth/userinfo`,
    scopes_supported: [...SCOPES, ...LOGIN_SCOPES],
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none', 'client_secret_basic', 'client_secret_post'],
    service_documentation: `${origin}/mcp`,
  }, { headers: { ...CORS, 'Cache-Control': 'public, max-age=3600' } });
}
export const OPTIONS = () => new NextResponse(null, { status: 204, headers: CORS });
