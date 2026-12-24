import 'server-only';

import { randomBytes, timingSafeEqual } from 'node:crypto';
import { db } from '@/lib/db';
import { SITE_URL } from '@/lib/seo';
import { hashApiKey } from '../lib/keys';
import { ACCESS_TTL_S, CODE_TTL_MS, LOGIN_ACCESS_TTL_S, REFRESH_TTL_MS, isLoginToken, loginScopes, redirectUriMatches, verifyPkce, type LoginScope } from '../lib/oauth';

/*
 * OAuth authorization server. MCP clients (public, PKCE) get tokens for Lenote's MCP; login clients (Lenote's own apps,
 * with a secret) get a short-lived token that only reads the profile at /api/oauth/userinfo, so they can sign people
 * in with their Lenote account. Tokens are ApiKey rows tied to the client, so revoking either works the same way.
 */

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
  // A login client skips the consent screen and only gets the profile; an MCP client's scope is read/write (canWrite).
  const login = !!client.secretHash;
  return { ok: true as const, client, login, scopes: login ? loginScopes(p.scope) : [], redirectUri: p.redirect_uri, codeChallenge: p.code_challenge };
}

type AuthorizeCheck = Extract<Awaited<ReturnType<typeof checkAuthorizeRequest>>, { ok: true }>;

/** Where to send the person back once they said yes (or, for a login client, simply signed in): the app, with a code. */
export async function approvedRedirect(check: AuthorizeCheck, input: { userId: string; canWrite: boolean; state?: string; issuer: string }) {
  const code = await issueCode({
    clientId: check.client.id, userId: input.userId, redirectUri: check.redirectUri, codeChallenge: check.codeChallenge,
    canWrite: check.login ? false : input.canWrite, scopes: check.scopes,
  });
  const back = new URL(check.redirectUri);
  if (input.state) back.searchParams.set('state', input.state);
  back.searchParams.set('iss', input.issuer);
  back.searchParams.set('code', code);
  return back.toString();
}

export async function issueCode(input: { clientId: string; userId: string; redirectUri: string; codeChallenge: string; canWrite: boolean; scopes?: string[] }) {
  const code = token('lnc_');
  await db.oAuthCode.create({ data: { ...input, hash: hashApiKey(code), expiresAt: new Date(Date.now() + CODE_TTL_MS) } });
  // Opportunistic cleanup of expired codes.
  void db.oAuthCode.deleteMany({ where: { expiresAt: { lt: new Date() } } }).catch(() => {});
  return code;
}

type TokenError = { error: 'invalid_request' | 'invalid_grant' | 'invalid_client' | 'unsupported_grant_type'; error_description: string };
type TokenPair = { access_token: string; token_type: 'Bearer'; expires_in: number; refresh_token?: string; scope: string };

const sameHash = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** A login client must prove itself with its secret; a public client has none to give. */
async function clientError(clientId: string, clientSecret: string | undefined): Promise<TokenError | null> {
  const client = await findClient(clientId);
  if (!client) return { error: 'invalid_client', error_description: 'Unknown client' };
  if (client.secretHash && !(clientSecret && sameHash(hashApiKey(clientSecret), client.secretHash))) {
    return { error: 'invalid_client', error_description: 'Client authentication failed' };
  }
  return null;
}

const pair = () => ({ access: token('lnt_'), refresh: token('lnr_') });
const scopeOf = (canWrite: boolean) => (canWrite ? 'read write' : 'read');

export async function exchangeCode(p: Record<string, string | undefined>): Promise<TokenPair | TokenError> {
  if (!p.code || !p.client_id || !p.redirect_uri) return { error: 'invalid_request', error_description: 'code, client_id and redirect_uri are required' };
  const bad = await clientError(p.client_id, p.client_secret);
  if (bad) return bad;
  // Single use: delete first, so a replayed code finds nothing.
  const code = await db.oAuthCode.delete({ where: { hash: hashApiKey(p.code) }, include: { client: true } }).catch(() => null);
  if (!code || code.expiresAt <= new Date()) return { error: 'invalid_grant', error_description: 'Code is invalid or expired' };
  if (code.clientId !== p.client_id || code.redirectUri !== p.redirect_uri) return { error: 'invalid_grant', error_description: 'Code was issued to another client or redirect URI' };
  if (!verifyPkce(p.code_verifier, code.codeChallenge)) return { error: 'invalid_grant', error_description: 'PKCE verification failed' };

  if (isLoginToken(code.scopes)) {
    // A login token: read the profile once, soon; no refresh token, so it never shows among the account's connected apps.
    const access = token('lnt_');
    await db.apiKey.create({
      data: {
        userId: code.userId, clientId: code.clientId, name: code.client.name.slice(0, 60), prefix: 'OAuth', scopes: code.scopes,
        hash: hashApiKey(access), expiresAt: new Date(Date.now() + LOGIN_ACCESS_TTL_S * 1000),
      },
    });
    // Opportunistic cleanup of spent login tokens (MCP tokens always have a refresh token; hand-made keys no client).
    void db.apiKey.deleteMany({ where: { clientId: { not: null }, refreshHash: null, expiresAt: { lt: new Date() } } }).catch(() => {});
    return { access_token: access, token_type: 'Bearer', expires_in: LOGIN_ACCESS_TTL_S, scope: code.scopes.join(' ') };
  }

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
  const bad = await clientError(p.client_id, p.client_secret);
  if (bad) return bad;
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

export type UserInfo = { sub: string; name: string; preferred_username?: string; picture?: string; profile?: string; email?: string };

/**
 * The profile a login token may read (OpenID Connect's standard claim names): who signed in, their name, username,
 * picture and profile page, and the email when "email" was granted. Null when the token is unknown, expired, not a
 * login token, or its account is locked.
 */
export async function userInfo(bearer: string, origin: string): Promise<UserInfo | null> {
  const row = await db.apiKey.findUnique({
    where: { hash: hashApiKey(bearer) },
    select: { expiresAt: true, scopes: true, user: { select: { id: true, name: true, username: true, image: true, email: true, status: true } } },
  });
  if (!row || !isLoginToken(row.scopes) || !row.scopes.includes('profile')) return null;
  if (!row.expiresAt || row.expiresAt <= new Date() || row.user.status !== 'ACTIVE') return null;
  const { user } = row;
  const info: UserInfo = { sub: user.id, name: user.name };
  if (user.username) {
    info.preferred_username = user.username;
    info.profile = `${origin}/${encodeURIComponent(user.username)}`;
  }
  if (user.image) info.picture = new URL(user.image, origin).toString();
  if (row.scopes.includes('email' satisfies LoginScope)) info.email = user.email;
  return info;
}
