import 'server-only';

import { randomBytes } from 'node:crypto';
import { db } from '@/lib/db';
import { SITE_URL } from '@/lib/seo';
import { hashApiKey } from '../lib/keys';
import { ACCESS_TTL_S, CODE_TTL_MS, REFRESH_TTL_MS, redirectUriMatches, verifyPkce } from '../lib/oauth';

/* OAuth authorization server for MCP clients. Tokens are ApiKey rows tied to the client, so revoking either works the same way. */

/**
 * The site's origin for OAuth (issuer, endpoints, the `iss` sent back to the app): the configured site in
 * production; while developing, the address the client used, so a tunnel (e.g. trycloudflare) works too.
 * Next builds req.url from the local server, so read the forwarded host first. Every OAuth step must use
 * this one function: clients reject the sign-in when `iss` and the metadata's issuer differ.
 */
export function originFromHeaders(h: Headers, fallback?: string) {
  if (process.env.NODE_ENV === 'production') return SITE_URL;
  const host = h.get('x-forwarded-host')?.split(',')[0]?.trim() || h.get('host');
  const proto = h.get('x-forwarded-proto')?.split(',')[0]?.trim() || (fallback ? new URL(fallback).protocol.replace(':', '') : 'http');
  return host ? `${proto}://${host}` : (fallback ? new URL(fallback).origin : SITE_URL);
}
export const publicOrigin = (req: Request) => originFromHeaders(req.headers, req.url);

const token = (prefix: string) => prefix + randomBytes(32).toString('base64url');

export async function findClient(clientId: unknown) {
  if (typeof clientId !== 'string' || clientId.length > 64) return null;
  return db.oAuthClient.findUnique({ where: { id: clientId } });
}

/** An authorization request that is safe to show a consent screen for, or why not. */
export async function checkAuthorizeRequest(p: Record<string, string | undefined>) {
  const client = await findClient(p.client_id);
  if (!client) return { ok: false as const, fatal: true, error: 'Ứng dụng chưa đăng ký hoặc không hợp lệ.' };
  if (!p.redirect_uri || !redirectUriMatches(client.redirectUris, p.redirect_uri)) {
    return { ok: false as const, fatal: true, error: 'Địa chỉ chuyển hướng không khớp với ứng dụng.' };
  }
  if (p.response_type !== 'code') return { ok: false as const, fatal: false, client, error: 'unsupported_response_type' };
  if (!p.code_challenge || !/^[A-Za-z0-9_-]{43}$/.test(p.code_challenge) || p.code_challenge_method !== 'S256') {
    return { ok: false as const, fatal: false, client, error: 'invalid_request' };
  }
  return { ok: true as const, client, redirectUri: p.redirect_uri, codeChallenge: p.code_challenge };
}

export async function issueCode(input: { clientId: string; userId: string; redirectUri: string; codeChallenge: string; canWrite: boolean }) {
  const code = token('lnc_');
  await db.oAuthCode.create({ data: { ...input, hash: hashApiKey(code), expiresAt: new Date(Date.now() + CODE_TTL_MS) } });
  // Opportunistic cleanup of expired codes.
  void db.oAuthCode.deleteMany({ where: { expiresAt: { lt: new Date() } } }).catch(() => {});
  return code;
}

type TokenError = { error: 'invalid_request' | 'invalid_grant' | 'invalid_client' | 'unsupported_grant_type'; error_description: string };
type TokenPair = { access_token: string; token_type: 'Bearer'; expires_in: number; refresh_token: string; scope: string };

const pair = () => ({ access: token('lnt_'), refresh: token('lnr_') });
const scopeOf = (canWrite: boolean) => (canWrite ? 'read write' : 'read');

export async function exchangeCode(p: Record<string, string | undefined>): Promise<TokenPair | TokenError> {
  if (!p.code || !p.client_id || !p.redirect_uri) return { error: 'invalid_request', error_description: 'code, client_id and redirect_uri are required' };
  // Single use: delete first, so a replayed code finds nothing.
  const code = await db.oAuthCode.delete({ where: { hash: hashApiKey(p.code) }, include: { client: true } }).catch(() => null);
  if (!code || code.expiresAt <= new Date()) return { error: 'invalid_grant', error_description: 'Code is invalid or expired' };
  if (code.clientId !== p.client_id || code.redirectUri !== p.redirect_uri) return { error: 'invalid_grant', error_description: 'Code was issued to another client or redirect URI' };
  if (!verifyPkce(p.code_verifier, code.codeChallenge)) return { error: 'invalid_grant', error_description: 'PKCE verification failed' };

  const t = pair();
  await db.apiKey.create({
    data: {
      userId: code.userId, clientId: code.clientId, name: code.client.name.slice(0, 60), prefix: 'OAuth', canWrite: code.canWrite,
      hash: hashApiKey(t.access), expiresAt: new Date(Date.now() + ACCESS_TTL_S * 1000),
      refreshHash: hashApiKey(t.refresh), refreshExpiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    },
  });
  return { access_token: t.access, token_type: 'Bearer', expires_in: ACCESS_TTL_S, refresh_token: t.refresh, scope: scopeOf(code.canWrite) };
}

export async function refreshTokens(p: Record<string, string | undefined>): Promise<TokenPair | TokenError> {
  if (!p.refresh_token || !p.client_id) return { error: 'invalid_request', error_description: 'refresh_token and client_id are required' };
  const row = await db.apiKey.findUnique({ where: { refreshHash: hashApiKey(p.refresh_token) }, select: { id: true, clientId: true, canWrite: true, refreshExpiresAt: true, user: { select: { status: true } } } });
  if (!row || row.clientId !== p.client_id || !row.refreshExpiresAt || row.refreshExpiresAt <= new Date() || row.user.status !== 'ACTIVE') {
    return { error: 'invalid_grant', error_description: 'Refresh token is invalid or expired' };
  }
  // Rotate both tokens; the old refresh token stops working.
  const t = pair();
  const updated = await db.apiKey.updateMany({
    where: { id: row.id, refreshHash: hashApiKey(p.refresh_token) },
    data: { hash: hashApiKey(t.access), expiresAt: new Date(Date.now() + ACCESS_TTL_S * 1000), refreshHash: hashApiKey(t.refresh), refreshExpiresAt: new Date(Date.now() + REFRESH_TTL_MS) },
  });
  if (updated.count !== 1) return { error: 'invalid_grant', error_description: 'Refresh token was already used' };
  return { access_token: t.access, token_type: 'Bearer', expires_in: ACCESS_TTL_S, refresh_token: t.refresh, scope: scopeOf(row.canWrite) };
}
