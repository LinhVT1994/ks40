import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';
import { allowApiRequest } from '@/lib/rate-limit';
import { bearerToken } from '../lib/keys';
import { ERR, SUPPORTED_VERSIONS, handleMessage, type ServerInfo, type Tool, type UiResource } from './protocol';
import { SERVER_INFO, toolsFor } from './tools';
import { UI_RESOURCES } from './ui';
import { viewerFromToken, type Viewer } from './auth';
import { publicOrigin } from './oauth';

/*
 * The MCP endpoints (Streamable HTTP, stateless, JSON replies).
 * /api/mcp: anyone; a bearer token (API key or OAuth) adds the account tools.
 * /api/mcp/account: a token is required, so clients that sign in with OAuth get the 401 that starts it.
 * Auth is only ever a bearer header, never cookies, so any origin may call (browser-based clients too).
 */

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Authorization, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID',
  'Access-Control-Expose-Headers': 'WWW-Authenticate',
  'Access-Control-Max-Age': '86400',
};
const BODY_MAX = 512 * 1024;
const RATE = { limit: 120, windowMs: 60_000 };

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  NextResponse.json(body, { status, headers: { ...CORS, 'Cache-Control': 'no-store', ...headers } });
const rpcError = (status: number, code: number, message: string, headers?: Record<string, string>) =>
  json({ jsonrpc: '2.0', id: null, error: { code, message } }, status, headers);

const clientIp = (req: NextRequest) =>
  req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';

/** One MCP server on this site: what it says it is and the tools it gives a caller. */
export type McpServer = { info: ServerInfo; tools: (viewer: Viewer | null) => Tool[]; resources: UiResource[]; rateKey: string };
const LENOTE: McpServer = { info: SERVER_INFO, tools: toolsFor, resources: UI_RESOURCES, rateKey: 'mcp' };

export async function handleMcpPost(req: NextRequest, { requireAuth, server = LENOTE }: { requireAuth: boolean; server?: McpServer }) {
  const version = req.headers.get('mcp-protocol-version');
  if (version && !(SUPPORTED_VERSIONS as readonly string[]).includes(version)) {
    return rpcError(400, ERR.invalidRequest, `Unsupported MCP-Protocol-Version: ${version}`);
  }
  if (!(await allowApiRequest(server.rateKey, clientIp(req), RATE.limit, RATE.windowMs))) {
    return rpcError(429, ERR.invalidRequest, 'Too many requests, slow down.');
  }

  const challenge = (error?: string) => {
    const path = new URL(req.url).pathname;
    const meta = `${publicOrigin(req)}/.well-known/oauth-protected-resource${path}`;
    return { 'WWW-Authenticate': `Bearer resource_metadata="${meta}", scope="read write"${error ? `, error="${error}"` : ''}` };
  };
  const token = bearerToken(req.headers.get('authorization'));
  const viewer = token ? await viewerFromToken(token) : null;
  if (token && !viewer) return rpcError(401, ERR.invalidRequest, 'Invalid or expired token', challenge('invalid_token'));
  if (requireAuth && !viewer) return rpcError(401, ERR.invalidRequest, 'Sign in with your Lenote account to use this endpoint', challenge());

  const raw = await req.text();
  if (raw.length > BODY_MAX) return rpcError(413, ERR.invalidRequest, 'Request too large');
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return rpcError(400, ERR.parse, 'Parse error'); }

  const tools = server.tools(viewer);
  // Batches were dropped from the spec in 2025-06-18; older clients may still send them.
  if (Array.isArray(body)) {
    if (body.length === 0 || body.length > 20) return rpcError(400, ERR.invalidRequest, 'Invalid batch');
    const replies = [];
    for (const m of body) replies.push(await handleMessage(m, tools, server.info, server.resources));
    const sent = replies.filter(Boolean);
    return sent.length ? json(sent) : new NextResponse(null, { status: 202, headers: CORS });
  }
  const reply = await handleMessage(body, tools, server.info, server.resources);
  return reply ? json(reply) : new NextResponse(null, { status: 202, headers: CORS });
}

/** No server-initiated stream: this server only answers requests. */
export const mcpGet = () => new NextResponse(null, { status: 405, headers: { ...CORS, Allow: 'POST, OPTIONS' } });
export const corsPreflight = () => new NextResponse(null, { status: 204, headers: CORS });
