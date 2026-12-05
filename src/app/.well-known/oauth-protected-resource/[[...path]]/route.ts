import { NextResponse, type NextRequest } from 'next/server';
import { CORS } from '@/features/mcp/server/http';
import { publicOrigin } from '@/features/mcp/server/oauth';
import { SCOPES } from '@/features/mcp/lib/oauth';

/** RFC 9728 metadata for the MCP endpoints and the Brain API: where to sign in. */
export async function GET(req: NextRequest, ctx: RouteContext<'/.well-known/oauth-protected-resource/[[...path]]'>) {
  const { path } = await ctx.params;
  const origin = publicOrigin(req);
  const sub = path?.join('/');
  const resource = sub === 'api/mcp' ? `${origin}/api/mcp`
    : sub === 'api/brain' ? `${origin}/api/brain`
    : `${origin}/api/mcp/account`;
  return NextResponse.json({
    resource,
    authorization_servers: [origin],
    scopes_supported: SCOPES,
    bearer_methods_supported: ['header'],
    resource_name: 'Lenote',
    resource_documentation: `${origin}/mcp`,
  }, { headers: { ...CORS, 'Cache-Control': 'public, max-age=3600' } });
}
export const OPTIONS = () => new NextResponse(null, { status: 204, headers: CORS });
