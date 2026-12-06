import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';
import { allowApiRequest } from '@/lib/rate-limit';
import { bearerToken } from '@/features/mcp/lib/keys';
import { viewerFromToken, type Viewer } from '@/features/mcp/server/auth';
import { publicOrigin } from '@/features/mcp/server/oauth';
import { BRAIN_LIMITS, cleanFileName, cleanMime, parseFileMeta, parseSessionKey } from '../lib/input';
import type { FileUpload } from './store';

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

/** Plain text (UTF-8), e.g. a decision tree outline for a prompt. */
export const text = (body: string, status = 200) =>
  new NextResponse(body, { status, headers: { ...CORS, 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' } });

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

/**
 * The files of a multipart upload (every "file" field), with the optional "kind", "note" and "session"
 * fields, or the reply to send instead. Shared by the API and the Brain site's own upload route.
 */
export async function readUploads(req: Request): Promise<{ files: FileUpload[]; session: string | null } | NextResponse> {
  const max = BRAIN_LIMITS.fileBytes * BRAIN_LIMITS.filesPerRequest + 64 * 1024;
  const length = Number(req.headers.get('content-length') ?? 0);
  if (length > max) return problem(413, 'too_large', `An upload may be at most ${max / 1024 / 1024 | 0} MB (${BRAIN_LIMITS.fileBytes / 1024 / 1024} MB per file)`);
  if (!(req.headers.get('content-type') ?? '').toLowerCase().startsWith('multipart/form-data')) {
    return badRequest('Send the files as multipart/form-data, each in a "file" field');
  }
  let form: FormData;
  try { form = await req.formData(); } catch { return badRequest('The multipart body could not be read'); }
  const parts = form.getAll('file').filter((v): v is File => typeof v !== 'string');
  if (parts.length === 0) return badRequest('No file: send each file in a "file" field');
  if (parts.length > BRAIN_LIMITS.filesPerRequest) return badRequest(`At most ${BRAIN_LIMITS.filesPerRequest} files per request`);
  const meta = parseFileMeta(form.get('kind'), form.get('note'));
  if (!meta.ok) return badRequest(meta.error);
  let session: string | null = null;
  const rawSession = form.get('session');
  if (typeof rawSession === 'string' && rawSession) {
    const s = parseSessionKey(rawSession);
    if (!s.ok) return badRequest(s.error);
    session = s.value;
  }
  const files: FileUpload[] = [];
  for (const part of parts) {
    if (part.size > BRAIN_LIMITS.fileBytes) return problem(413, 'too_large', `"${cleanFileName(part.name)}" is larger than ${BRAIN_LIMITS.fileBytes / 1024 / 1024} MB`);
    files.push({ ...meta.value, name: cleanFileName(part.name || 'file'), mime: cleanMime(part.type), bytes: Buffer.from(await part.arrayBuffer()) });
  }
  return { files, session };
}
