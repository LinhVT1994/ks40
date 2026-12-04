import 'server-only';

import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Short-lived tokens that open Lenote's own editor inside Claude (/embed/editor/[id]): the editor runs
 * in a frame on claude.ai where the site's login cookie isn't sent, so the token stands in for it.
 * A token names one user and one article and expires after EDITOR_TOKEN_TTL; it is signed with
 * AUTH_SECRET (HMAC-SHA256), so nothing is stored.
 */
export const EDITOR_TOKEN_TTL_MS = 30 * 60_000;

type Claims = { u: string; a: string; e: number };

const secret = () => {
  const s = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!s) throw new Error('AUTH_SECRET is not set');
  return s;
};
const sign = (body: string) => createHmac('sha256', secret()).update(`lenote-editor.${body}`).digest('base64url');

export function signEditorToken(userId: string, articleId: string): { token: string; expiresAt: Date } {
  const expiresAt = new Date(Date.now() + EDITOR_TOKEN_TTL_MS);
  const body = Buffer.from(JSON.stringify({ u: userId, a: articleId, e: expiresAt.getTime() } satisfies Claims)).toString('base64url');
  return { token: `${body}.${sign(body)}`, expiresAt };
}

/** The user the token was issued to, when it is genuine, unexpired and for this article; null otherwise. */
export function verifyEditorToken(token: string | null | undefined, articleId?: string): { userId: string; articleId: string } | null {
  if (!token) return null;
  const [body, mac] = token.split('.');
  if (!body || !mac) return null;
  const want = Buffer.from(sign(body));
  const got = Buffer.from(mac);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  let c: Claims;
  try { c = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch { return null; }
  if (typeof c.u !== 'string' || typeof c.a !== 'string' || typeof c.e !== 'number' || c.e < Date.now()) return null;
  if (articleId !== undefined && c.a !== articleId) return null;
  return { userId: c.u, articleId: c.a };
}

/** The bearer token of a request, if any. */
export const bearer = (req: Request) => req.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1] ?? null;
