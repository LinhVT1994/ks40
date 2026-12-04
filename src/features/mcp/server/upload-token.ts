import 'server-only';

import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Short-lived tokens that let a client connected over MCP send an image file to POST /api/upload
 * (for example `curl -F file=@cover.png` from Claude Code), without handing it the user's key.
 * A token names one user, may only upload images, and expires after UPLOAD_TOKEN_TTL_MS. It is signed
 * with AUTH_SECRET (HMAC-SHA256) under its own prefix, so an editor token is not accepted as one.
 */
export const UPLOAD_TOKEN_TTL_MS = 15 * 60_000;

type Claims = { u: string; e: number };

const secret = () => {
  const s = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!s) throw new Error('AUTH_SECRET is not set');
  return s;
};
const sign = (body: string) => createHmac('sha256', secret()).update(`lenote-upload.${body}`).digest('base64url');

export function signUploadToken(userId: string): { token: string; expiresAt: Date } {
  const expiresAt = new Date(Date.now() + UPLOAD_TOKEN_TTL_MS);
  const body = Buffer.from(JSON.stringify({ u: userId, e: expiresAt.getTime() } satisfies Claims)).toString('base64url');
  return { token: `up.${body}.${sign(body)}`, expiresAt };
}

/** The user the token was issued to, when it is genuine and unexpired; null otherwise. */
export function verifyUploadToken(token: string | null | undefined): { userId: string } | null {
  if (!token?.startsWith('up.')) return null;
  const [, body, mac] = token.split('.');
  if (!body || !mac) return null;
  const want = Buffer.from(sign(body));
  const got = Buffer.from(mac);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  let c: Claims;
  try { c = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch { return null; }
  if (typeof c.u !== 'string' || typeof c.e !== 'number' || c.e < Date.now()) return null;
  return { userId: c.u };
}
