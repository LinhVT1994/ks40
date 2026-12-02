import { createHash } from 'node:crypto';

/* Pure OAuth 2.1 helpers (public clients, PKCE S256) for "Sign in with Lenote" in MCP clients. */

export const SCOPES = ['read', 'write'] as const;
export const CODE_TTL_MS = 10 * 60_000;
export const ACCESS_TTL_S = 24 * 3600;
export const REFRESH_TTL_MS = 90 * 24 * 3600_000;
export const CLIENT_NAME_MAX = 100;

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);
const BLOCKED_SCHEMES = new Set(['javascript:', 'data:', 'file:', 'vbscript:', 'blob:', 'about:']);

/**
 * Whether an app may register this redirect URI: https anywhere, http only to this machine
 * (CLI clients such as Claude Code), or an app's own scheme (cursor://, vscode://).
 */
export function isAllowedRedirectUri(raw: unknown): raw is string {
  if (typeof raw !== 'string' || raw.length > 500) return false;
  let u: URL;
  try { u = new URL(raw); } catch { return false; }
  if (u.hash || u.username || u.password) return false;
  if (BLOCKED_SCHEMES.has(u.protocol)) return false;
  if (u.protocol === 'https:') return !!u.hostname;
  if (u.protocol === 'http:') return LOOPBACK.has(u.hostname);
  return /^[a-z][a-z0-9+.-]*:$/.test(u.protocol);
}

/** Whether `given` matches a registered URI. Loopback URIs may use any port (RFC 8252 §7.3). */
export function redirectUriMatches(registered: string[], given: string): boolean {
  if (registered.includes(given)) return true;
  let g: URL;
  try { g = new URL(given); } catch { return false; }
  if (g.protocol !== 'http:' || !LOOPBACK.has(g.hostname)) return false;
  return registered.some(r => {
    try {
      const u = new URL(r);
      return u.protocol === 'http:' && u.hostname === g.hostname && u.pathname === g.pathname && u.search === g.search;
    } catch { return false; }
  });
}

export type Registration = { ok: true; name: string; redirectUris: string[] } | { ok: false; error: string };

/** Check a dynamic client registration request (RFC 7591), public clients only. */
export function parseRegistration(body: unknown): Registration {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Body must be a JSON object' };
  const b = body as Record<string, unknown>;
  const uris = b.redirect_uris;
  if (!Array.isArray(uris) || uris.length === 0 || uris.length > 10) return { ok: false, error: 'redirect_uris must list 1 to 10 URIs' };
  if (!uris.every(isAllowedRedirectUri)) return { ok: false, error: 'Each redirect URI must be https, http on localhost, or an app scheme' };
  const method = b.token_endpoint_auth_method;
  if (method !== undefined && method !== 'none') return { ok: false, error: 'Only public clients (token_endpoint_auth_method "none") are supported' };
  const grants = b.grant_types;
  if (grants !== undefined && (!Array.isArray(grants) || grants.some(g => g !== 'authorization_code' && g !== 'refresh_token'))) {
    return { ok: false, error: 'Only authorization_code and refresh_token grants are supported' };
  }
  const rawName = typeof b.client_name === 'string' ? b.client_name.replace(/\s+/g, ' ').trim() : '';
  const name = (rawName || 'Ứng dụng MCP').slice(0, CLIENT_NAME_MAX);
  return { ok: true, name, redirectUris: [...new Set(uris as string[])] };
}

/** PKCE S256: base64url(sha256(verifier)) must equal the challenge. */
export function verifyPkce(verifier: unknown, challenge: string): boolean {
  if (typeof verifier !== 'string' || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return false;
  return createHash('sha256').update(verifier).digest('base64url') === challenge;
}

export const isPkceChallenge = (c: unknown): c is string => typeof c === 'string' && /^[A-Za-z0-9_-]{43}$/.test(c);

/** The requested scopes we know; "write" only counts when asked for. Unknown scopes are ignored. */
export const wantsWrite = (scope: unknown) => typeof scope === 'string' && scope.split(/\s+/).includes('write');
