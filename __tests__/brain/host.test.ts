import { describe, expect, it } from 'vitest';
import { allowedRedirect, brainEntryUrl, brainHostRoute, brainOrigin, brainPath, isBrainHost, showBrainLink } from '@/features/brain/lib/host';

const ORIGIN = 'https://brain.lenote.dev';

describe('brainOrigin', () => {
  it('reads an http(s) origin and drops the path', () => {
    expect(brainOrigin('https://brain.lenote.dev/x')).toBe(ORIGIN);
    expect(brainOrigin(undefined)).toBeNull();
    expect(brainOrigin('ftp://brain.lenote.dev')).toBeNull();
    expect(brainOrigin('not a url')).toBeNull();
  });
});

describe('isBrainHost', () => {
  it('matches the configured host and brain.* hosts, with or without port', () => {
    expect(isBrainHost('brain.lenote.dev', ORIGIN)).toBe(true);
    expect(isBrainHost('BRAIN.localhost:3000', null)).toBe(true);
    expect(isBrainHost('lenote.dev', ORIGIN)).toBe(false);
    expect(isBrainHost('localhost:3000', null)).toBe(false);
    expect(isBrainHost(null, ORIGIN)).toBe(false);
  });
});

describe('brainHostRoute', () => {
  it('rewrites pages under /brain', () => {
    expect(brainHostRoute('/')).toEqual({ kind: 'rewrite', to: '/brain' });
    expect(brainHostRoute('/p1')).toEqual({ kind: 'rewrite', to: '/brain/p1' });
    expect(brainHostRoute('/p1/sessions/a%20b')).toEqual({ kind: 'rewrite', to: '/brain/p1/sessions/a%20b' });
  });
  it('redirects /brain URLs to their short form', () => {
    expect(brainHostRoute('/brain')).toEqual({ kind: 'redirect', to: '/' });
    expect(brainHostRoute('/brain/p1')).toEqual({ kind: 'redirect', to: '/p1' });
  });
  it('leaves sign-in pages and files alone', () => {
    for (const p of ['/login', '/register/x', '/oauth/authorize', '/onboarding', '/favicon.ico', '/_next/static/a.js']) {
      expect(brainHostRoute(p)).toEqual({ kind: 'pass' });
    }
    expect(brainHostRoute('/loginx')).toEqual({ kind: 'rewrite', to: '/brain/loginx' });
    expect(brainHostRoute('/brainy')).toEqual({ kind: 'rewrite', to: '/brain/brainy' });
  });
});

describe('brainPath / brainEntryUrl', () => {
  it('links short on the Brain host and under /brain elsewhere', () => {
    expect(brainPath(true)).toBe('/');
    expect(brainPath(true, 'p1')).toBe('/p1');
    expect(brainPath(false)).toBe('/brain');
    expect(brainPath(false, '/p1/sessions/s')).toBe('/brain/p1/sessions/s');
  });
  it('enters Brain on its host when configured', () => {
    expect(brainEntryUrl(ORIGIN)).toBe(`${ORIGIN}/`);
    expect(brainEntryUrl(null)).toBe('/brain');
  });
});

describe('allowedRedirect', () => {
  const base = 'https://lenote.dev';
  it('keeps relative, same-site and Brain URLs', () => {
    expect(allowedRedirect('/me', base, ORIGIN)).toBe('https://lenote.dev/me');
    expect(allowedRedirect('https://lenote.dev/x', base, ORIGIN)).toBe('https://lenote.dev/x');
    expect(allowedRedirect('https://brain.lenote.dev/p1', base, ORIGIN)).toBe('https://brain.lenote.dev/p1');
  });
  it('falls back to the site for anything else', () => {
    expect(allowedRedirect('https://evil.dev/', base, ORIGIN)).toBe(base);
    expect(allowedRedirect('//evil.dev/x', base, ORIGIN)).toBe(base);
    expect(allowedRedirect('https://brain.lenote.dev/p1', base, null)).toBe(base);
    expect(allowedRedirect('https://brain.lenote.dev.evil.dev/', base, ORIGIN)).toBe(base);
  });
});

describe('showBrainLink', () => {
  it('shows the Brain links to admins only until Brain is public', () => {
    expect(showBrainLink('ADMIN', false)).toBe(true);
    expect(showBrainLink('USER', false)).toBe(false);
    expect(showBrainLink(undefined, false)).toBe(false);
    expect(showBrainLink('USER', true)).toBe(true);
  });
});
