import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { bearerToken, generateApiKey, hashApiKey, parseKeyName } from '@/features/mcp/lib/keys';
import { isAllowedRedirectUri, parseRegistration, redirectUriMatches, verifyPkce, wantsWrite } from '@/features/mcp/lib/oauth';
import { baseSlug, parseArticleFields, readTimeOf } from '@/features/mcp/lib/article-input';

describe('API keys', () => {
  it('generates unique keys and stores only a hash', () => {
    const a = generateApiKey(), b = generateApiKey();
    expect(a.key).toMatch(/^lnt_[A-Za-z0-9_-]{43}$/);
    expect(a.key).not.toBe(b.key);
    expect(a.hash).toBe(hashApiKey(a.key));
    expect(a.hash).not.toContain(a.key.slice(4));
    expect(a.key.startsWith(a.prefix)).toBe(true);
  });

  it('reads bearer tokens; an empty one means no token', () => {
    expect(bearerToken('Bearer lnt_abc')).toBe('lnt_abc');
    expect(bearerToken('bearer   lnt_abc ')).toBe('lnt_abc');
    expect(bearerToken('Bearer ')).toBeNull();
    expect(bearerToken('Bearer')).toBeNull();
    expect(bearerToken(null)).toBeNull();
  });

  it('validates key names', () => {
    expect(parseKeyName('  Claude   Code ')).toBe('Claude Code');
    expect(parseKeyName('')).toBeNull();
    expect(parseKeyName('x'.repeat(61))).toBeNull();
    expect(parseKeyName(5)).toBeNull();
  });
});

describe('OAuth', () => {
  it('allows https, loopback http and app schemes as redirect URIs', () => {
    for (const ok of ['https://claude.ai/api/mcp/auth_callback', 'http://localhost:6274/callback', 'http://127.0.0.1:33418/', 'cursor://anysphere.cursor-retrieval/oauth/callback', 'vscode://vscode.github-authentication/did-authenticate']) {
      expect(isAllowedRedirectUri(ok), ok).toBe(true);
    }
    for (const bad of ['http://evil.example/cb', 'javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'https://claude.ai/cb#frag', 'https://user:pw@claude.ai/cb', 'not a url', 42]) {
      expect(isAllowedRedirectUri(bad), String(bad)).toBe(false);
    }
  });

  it('matches redirect URIs exactly, except loopback ports', () => {
    const reg = ['https://claude.ai/api/mcp/auth_callback', 'http://localhost:3118/callback'];
    expect(redirectUriMatches(reg, 'https://claude.ai/api/mcp/auth_callback')).toBe(true);
    expect(redirectUriMatches(reg, 'https://claude.ai/api/mcp/auth_callback?x=1')).toBe(false);
    expect(redirectUriMatches(reg, 'http://localhost:51000/callback')).toBe(true);
    expect(redirectUriMatches(reg, 'http://localhost:51000/other')).toBe(false);
    expect(redirectUriMatches(reg, 'http://127.0.0.1:3118/callback')).toBe(false);
  });

  it('parses client registrations', () => {
    expect(parseRegistration({ redirect_uris: ['https://claude.ai/cb'], client_name: '  Claude  ' })).toEqual({ ok: true, name: 'Claude', redirectUris: ['https://claude.ai/cb'] });
    expect(parseRegistration({ redirect_uris: ['https://claude.ai/cb'] })).toMatchObject({ ok: true, name: 'Ứng dụng MCP' });
    expect(parseRegistration({ redirect_uris: [] }).ok).toBe(false);
    expect(parseRegistration({ redirect_uris: ['http://evil.example/cb'] }).ok).toBe(false);
    expect(parseRegistration({ redirect_uris: ['https://a.b/cb'], token_endpoint_auth_method: 'client_secret_basic' }).ok).toBe(false);
    expect(parseRegistration({ redirect_uris: ['https://a.b/cb'], grant_types: ['client_credentials'] }).ok).toBe(false);
    expect(parseRegistration(null).ok).toBe(false);
  });

  it('verifies PKCE S256', () => {
    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    expect(verifyPkce(verifier, challenge)).toBe(true);
    expect(verifyPkce(verifier + 'x', challenge)).toBe(false);
    expect(verifyPkce('short', challenge)).toBe(false);
    expect(verifyPkce(undefined, challenge)).toBe(false);
  });

  it('only grants write when asked', () => {
    expect(wantsWrite('read write')).toBe(true);
    expect(wantsWrite('read')).toBe(false);
    expect(wantsWrite(undefined)).toBe(false);
  });
});

describe('article input', () => {
  const ok = { title: 'Giới thiệu Revit API', content: 'Nội dung '.repeat(10), topic: 'xay-dung-bim' };

  it('requires title, content and topic for a new draft', () => {
    expect(parseArticleFields(ok, true)).toMatchObject({ ok: true, fields: { title: 'Giới thiệu Revit API', topic: 'xay-dung-bim' } });
    expect(parseArticleFields({ title: ok.title }, true)).toEqual({ ok: false, error: 'Thiếu "content", "topic".' });
  });

  it('checks lengths and tags', () => {
    expect(parseArticleFields({ ...ok, title: 'ab' }, true).ok).toBe(false);
    expect(parseArticleFields({ ...ok, content: 'ngắn' }, true).ok).toBe(false);
    expect(parseArticleFields({ ...ok, summary: 'x'.repeat(501) }, true).ok).toBe(false);
    expect(parseArticleFields({ ...ok, tags: 'revit' }, true).ok).toBe(false);
    expect(parseArticleFields({ ...ok, tags: Array.from({ length: 11 }, (_, i) => `t${i}`) }, true).ok).toBe(false);
    expect(parseArticleFields({ ...ok, tags: ['Revit', 'revit', ' API '] }, true)).toMatchObject({ ok: true, fields: { tags: ['Revit', 'API'] } });
  });

  it('needs at least one field to update', () => {
    expect(parseArticleFields({}, false).ok).toBe(false);
    expect(parseArticleFields({ summary: 'Mới' }, false)).toEqual({ ok: true, fields: { summary: 'Mới' } });
  });

  it('derives slugs and read time', () => {
    expect(baseSlug('Giới thiệu Revit API: Phần 1')).toBe('gioi-thieu-revit-api-phan-1');
    expect(baseSlug('!!!')).toBe('bai-viet');
    expect(readTimeOf('từ '.repeat(1000))).toBe(5);
    expect(readTimeOf('ngắn')).toBe(1);
  });
});
