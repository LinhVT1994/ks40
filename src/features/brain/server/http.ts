import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';
import { allowApiRequest } from '@/lib/rate-limit';
import { bearerToken } from '@/features/mcp/lib/keys';
import { viewerFromToken, type Viewer } from '@/features/mcp/server/auth';
import { publicOrigin } from '@/features/mcp/server/oauth';
import { BRAIN_LIMITS } from '../lib/input';

/*
 * Plumbing shared by the /api/brain routes: CORS, JSON replies, bearer auth and the per-user rate limit.
 * Auth is a bearer header only (API key or OAuth token, as for MCP), never cookies, so any origin may call.
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Idempotency-Key',
  'Access-Control-Expose-Headers': 'WWW-Authenticate, Retry-After',
  'Access-Control-Max-Age': '86400',
};
const RATE = { limit: 300, windowMs: 60_000 };

export const reply = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  NextResponse.json(body, { status, headers: { ...CORS, 'Cache-Control': 'no-store', ...headers } });

export const problem = (status: number, error: string, message: string, extra: Record<string, unknown> = {}, headers?: Record<string, string>) =>
  reply({ error, message, ...extra }, status, headers);

export const badRequest = (message: string) => problem(400, 'invalid_request', message);
export const notFound = (what = 'Not found') => problem(404, 'not_found', what);
export const noContent = () => new NextResponse(null, { status: 204, headers: CORS });
export const preflight = () => new NextResponse(null, { status: 204, headers: CORS });

/** The signed-in caller, or the reply to send instead (401 with the OAuth challenge, or 429). */
export async function requireViewer(req: NextRequest): Promise<Viewer | NextResponse> {
  const challenge = (error?: string) => ({
    'WWW-Authenticate': `Bearer resource_metadata="${publicOrigin(req)}/.well-known/oauth-protected-resource/api/brain"${error ? `, error="${error}"` : ''}`,
  });
  const token = bearerToken(req.headers.get('authorization'));
  if (!token) return problem(401, 'unauthorized', 'Sign in with your Lenote account: send Authorization: Bearer <token>', {}, challenge());
  const viewer = await viewerFromToken(token);
  if (!viewer) return problem(401, 'invalid_token', 'The token is invalid or expired', {}, challenge('invalid_token'));
  if (!(await allowApiRequest('brain', viewer.id, RATE.limit, RATE.windowMs))) {
    return problem(429, 'rate_limited', 'Too many requests, slow down.', {}, { 'Retry-After': '60' });
  }
  return viewer;
}

/** The request body as JSON, or the reply to send instead. */
export async function readJson(req: NextRequest): Promise<{ body: unknown } | NextResponse> {
  const length = Number(req.headers.get('content-length') ?? 0);
  if (length > BRAIN_LIMITS.bodyBytes) return problem(413, 'too_large', `The body may be at most ${BRAIN_LIMITS.bodyBytes / 1024 / 1024} MB`);
  const raw = await req.text();
  if (new TextEncoder().encode(raw).length > BRAIN_LIMITS.bodyBytes) return problem(413, 'too_large', `The body may be at most ${BRAIN_LIMITS.bodyBytes / 1024 / 1024} MB`);
  try {
    return { body: JSON.parse(raw) };
  } catch {
    return badRequest('The body is not valid JSON');
  }
}

export const isReply = (v: unknown): v is NextResponse => v instanceof NextResponse;
