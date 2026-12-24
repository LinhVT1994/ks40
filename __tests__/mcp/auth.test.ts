import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { bearerToken, generateApiKey, hashApiKey, parseKeyName } from '@/features/mcp/lib/keys';
import { clientCredentials, isAllowedRedirectUri, isLoginToken, loginScopes, parseRegistration, redirectUriMatches, verifyPkce, wantsWrite } from '@/features/mcp/lib/oauth';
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

  it('gives login clients the profile, and the email only when asked; never read or write', () => {
    expect(loginScopes('profile email')).toEqual(['profile', 'email']);
    expect(loginScopes('openid email')).toEqual(['profile', 'email']);
    expect(loginScopes('read write')).toEqual(['profile']);
    expect(loginScopes(undefined)).toEqual(['profile']);
  });

  it('tells login tokens from keys and MCP tokens', () => {
    expect(isLoginToken(['profile'])).toBe(true);
    expect(isLoginToken(['profile', 'email'])).toBe(true);
    expect(isLoginToken([])).toBe(false);
    expect(isLoginToken(['read', 'write'])).toBe(false);
  });

  it('reads client credentials from HTTP Basic or the body', () => {
    const basic = (id: string, secret: string) => 'Basic ' + Buffer.from(`${encodeURIComponent(id)}:${encodeURIComponent(secret)}`).toString('base64');
    expect(clientCredentials(basic('c1', 'lns_a:b'), {})).toEqual({ ok: true, clientId: 'c1', clientSecret: 'lns_a:b' });
    expect(clientCredentials(basic('c1', 's'), { client_id: 'c1' })).toEqual({ ok: true, clientId: 'c1', clientSecret: 's' });
    expect(clientCredentials(basic('c1', 's'), { client_id: 'c2' })).toEqual({ ok: false });
    expect(clientCredentials('Basic ' + Buffer.from('nocolon').toString('base64'), {})).toEqual({ ok: false });
    expect(clientCredentials(null, { client_id: 'c1', client_secret: 's' })).toEqual({ ok: true, clientId: 'c1', clientSecret: 's' });
    expect(clientCredentials('Bearer x', { client_id: 'c1' })).toEqual({ ok: true, clientId: 'c1', clientSecret: undefined });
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

import { isValidSlug, parseSeoFields, seoCheck, seoReport } from '@/features/mcp/lib/seo';

describe('SEO check', () => {
  const body = ['## Revit API là gì', 'Đoạn mở đầu. '.repeat(120), '## Bắt đầu', 'Xem [thuật ngữ BIM](https://lenote.dev/glossary/bim).', '![Sơ đồ](a.png)'].join('\n\n');
  const good = {
    title: 'Revit API cho người mới: bắt đầu từ con số 0',
    slug: 'revit-api-cho-nguoi-moi',
    summary: 'Hướng dẫn Revit API cho người mới: cài đặt môi trường, viết add-in đầu tiên bằng C# và các lỗi thường gặp khi bắt đầu lập trình Revit.',
    content: body,
    tags: ['Revit', 'Revit API', 'C#'],
    ogImage: 'https://cdn.example/revit.png',
  };

  it('passes a well-formed article', () => {
    expect(seoCheck(good)).toEqual([]);
    expect(seoReport(good, 'https://lenote.dev/article/x')).toMatch(/SEO: ổn/);
    expect(seoReport(good, 'https://lenote.dev/article/x')).toContain('Canonical: https://lenote.dev/article/x');
  });

  it('flags the common problems, errors first', () => {
    const issues = seoCheck({ ...good, title: 'Revit', summary: null, content: '# Tiêu đề\n\nngắn ![](x.png)', tags: [] });
    expect(issues[0].level).toBe('error');
    const all = issues.map(i => i.text).join('\n');
    for (const bit of ['Thiếu meta description', 'tiêu đề cấp 1', 'hơi ngắn', 'ít nhất 2 mục', 'từ:', '0 thẻ', 'alt', 'link nội bộ']) expect(all).toContain(bit);
  });

  it('ignores headings inside code blocks', () => {
    expect(seoCheck({ ...good, content: good.content + '\n\n```bash\n# comment\n```' }).some(i => i.text.includes('cấp 1'))).toBe(false);
  });

  it('validates chosen slugs', () => {
    expect(isValidSlug('revit-api-cho-nguoi-moi')).toBe(true);
    for (const bad of ['Revit-API', 'tiếng-việt', 'a--b', '-ab', 'ab', 'x'.repeat(81)]) expect(isValidSlug(bad), bad).toBe(false);
  });
});

describe('SEO overrides', () => {
  it('parses, clears and rejects fields', () => {
    expect(parseSeoFields({ seo_title: '  Revit API  ', seo_description: '', canonical_url: 'https://blog.example/revit', og_image: '/uploads/images/a.webp' }))
      .toEqual({ ok: true, fields: { seoTitle: 'Revit API', seoDescription: null, canonicalUrl: 'https://blog.example/revit', ogImage: '/uploads/images/a.webp' } });
    expect(parseSeoFields({})).toEqual({ ok: true, fields: {} });
    expect(parseSeoFields({ canonical_url: 'http://insecure.example' }).ok).toBe(false);
    expect(parseSeoFields({ canonical_url: 'javascript:alert(1)' }).ok).toBe(false);
    expect(parseSeoFields({ og_image: '/uploads/../etc/passwd' }).ok).toBe(false);
    expect(parseSeoFields({ og_image: 'https://u:p@x.example/a.png' }).ok).toBe(false);
    expect(parseSeoFields({ seo_title: 'x'.repeat(101) }).ok).toBe(false);
    expect(parseSeoFields({ seo_description: 5 }).ok).toBe(false);
  });

  it('checks what search engines will see', () => {
    const base = { title: 'Một tiêu đề rất dài '.repeat(5), slug: 'a-b', summary: null, content: '', tags: [] };
    const without = seoCheck(base).map(i => i.text).join('\n');
    expect(without).toContain('Tiêu đề');
    expect(without).toContain('Thiếu meta description');
    expect(without).toContain('ảnh chia sẻ');
    const withSeo = seoCheck({ ...base, seoTitle: 'Revit API cho người mới bắt đầu từ đầu', seoDescription: 'x'.repeat(130), ogImage: 'https://x.example/a.png' }).map(i => i.text).join('\n');
    expect(withSeo).not.toContain('Tiêu đề');
    expect(withSeo).not.toContain('meta description');
    expect(withSeo).not.toContain('ảnh chia sẻ');
  });
});

