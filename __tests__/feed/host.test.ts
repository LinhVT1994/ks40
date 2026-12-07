import { describe, expect, it } from 'vitest';
import { communityHostRoute, communityOrigin, communityUrl, isCommunityHost, mainOriginFor } from '@/features/community/lib/host';

const ORIGIN = 'https://community.lenote.dev';
const SITE = 'https://lenote.dev';

describe('communityOrigin / isCommunityHost', () => {
  it('reads an http(s) origin', () => {
    expect(communityOrigin('https://community.lenote.dev/x')).toBe(ORIGIN);
    expect(communityOrigin(undefined)).toBeNull();
    expect(communityOrigin('nope')).toBeNull();
  });
  it('matches the configured host and community.* hosts', () => {
    expect(isCommunityHost('community.lenote.dev', ORIGIN)).toBe(true);
    expect(isCommunityHost('COMMUNITY.localhost:3000', null)).toBe(true);
    expect(isCommunityHost('lenote.dev', ORIGIN)).toBe(false);
    expect(isCommunityHost(null, ORIGIN)).toBe(false);
  });
});

describe('communityHostRoute', () => {
  it('rewrites the community pages under /community', () => {
    expect(communityHostRoute('/')).toEqual({ kind: 'rewrite', to: '/community' });
    expect(communityHostRoute('/ai-cong-cu')).toEqual({ kind: 'rewrite', to: '/community/ai-cong-cu' });
    expect(communityHostRoute('/post/abc123')).toEqual({ kind: 'rewrite', to: '/community/post/abc123' });
    expect(communityHostRoute('/me')).toEqual({ kind: 'rewrite', to: '/community/me' });
    expect(communityHostRoute('/members')).toEqual({ kind: 'main', to: '/authors' });
    expect(communityHostRoute('/join/XYZ')).toEqual({ kind: 'rewrite', to: '/community/join/XYZ' });
  });
  it('redirects /community/... to its short form', () => {
    expect(communityHostRoute('/community')).toEqual({ kind: 'redirect', to: '/' });
    expect(communityHostRoute('/community/post/a')).toEqual({ kind: 'redirect', to: '/post/a' });
  });
  it('sends Lenote pages to the main site', () => {
    expect(communityHostRoute('/@linhvu')).toEqual({ kind: 'main', to: '/@linhvu' });
    expect(communityHostRoute('/article/x')).toEqual({ kind: 'main', to: '/article/x' });
    expect(communityHostRoute('/settings')).toEqual({ kind: 'main', to: '/settings' });
    expect(communityHostRoute('/tools')).toEqual({ kind: 'main', to: '/tools' });
  });
  it('leaves sign-in and files alone', () => {
    expect(communityHostRoute('/login')).toEqual({ kind: 'pass' });
    expect(communityHostRoute('/onboarding/step')).toEqual({ kind: 'pass' });
    expect(communityHostRoute('/icon.png')).toEqual({ kind: 'pass' });
  });
});

describe('communityUrl', () => {
  it('builds public addresses on Lenote', () => {
    expect(communityUrl('/', SITE)).toBe('https://lenote.dev/community');
    expect(communityUrl('/post/a', SITE)).toBe('https://lenote.dev/community/post/a');
    expect(communityUrl('post/a', SITE + '/')).toBe('https://lenote.dev/community/post/a');
  });
});

describe('mainOriginFor', () => {
  it('drops "community." and keeps the port and scheme', () => {
    expect(mainOriginFor('community.localhost:3000', null, 'https://dev.lenote.dev')).toBe('http://localhost:3000');
    expect(mainOriginFor('community.lenote.dev', 'https', 'https://x.dev')).toBe('https://lenote.dev');
    expect(mainOriginFor('community.lenote.dev', 'http:', 'https://x.dev')).toBe('http://lenote.dev');
  });
  it('falls back for another host', () => {
    expect(mainOriginFor('forum.example.com', 'https', 'https://lenote.dev/')).toBe('https://lenote.dev');
    expect(mainOriginFor(null, null, 'https://lenote.dev')).toBe('https://lenote.dev');
  });
});
