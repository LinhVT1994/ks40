/**
 * Entry pages get one canonical source, even when an app browser hides the referrer.
 */
import { describe, it, expect } from 'vitest';
import { shareUrl, sourceOf, sourceLabel } from '@/lib/traffic-source';

const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

describe('sourceOf', () => {
  it('prefers the utm_source/ref tag and maps common aliases', () => {
    expect(sourceOf({ tag: 'FB', userAgent: SAFARI, referrerHost: 'google.com' })).toBe('facebook.com');
    expect(sourceOf({ tag: 'tiktok', userAgent: SAFARI, referrerHost: null })).toBe('tiktok.com');
    expect(sourceOf({ tag: 'newsletter', userAgent: SAFARI, referrerHost: null })).toBe('email');
    expect(sourceOf({ tag: 'My Group!', userAgent: SAFARI, referrerHost: null })).toBe('mygroup');
  });

  it('reads ad click ids when there is no tag', () => {
    expect(sourceOf({ clickIds: { fbclid: true }, userAgent: SAFARI, referrerHost: null })).toBe('facebook.com');
    expect(sourceOf({ clickIds: { ttclid: true }, userAgent: SAFARI, referrerHost: null })).toBe('tiktok.com');
  });

  it('recognises in-app browsers that send no referrer', () => {
    expect(sourceOf({ userAgent: `${SAFARI} musical_ly_37.0.0 BytedanceWebview/d8a21c6`, referrerHost: null })).toBe('tiktok.com');
    expect(sourceOf({ userAgent: `${SAFARI} [FBAN/FBIOS;FBAV/470.0]`, referrerHost: null })).toBe('facebook.com');
    expect(sourceOf({ userAgent: `${SAFARI} Instagram 350.0`, referrerHost: null })).toBe('instagram.com');
    expect(sourceOf({ userAgent: `${SAFARI} Zalo iOS/24.11`, referrerHost: null })).toBe('zalo.me');
  });

  it('folds referrer variants into one source', () => {
    expect(sourceOf({ userAgent: SAFARI, referrerHost: 'l.facebook.com' })).toBe('facebook.com');
    expect(sourceOf({ userAgent: SAFARI, referrerHost: 'm.facebook.com' })).toBe('facebook.com');
    expect(sourceOf({ userAgent: SAFARI, referrerHost: 't.co' })).toBe('x.com');
    expect(sourceOf({ userAgent: SAFARI, referrerHost: 'google.com.vn' })).toBe('google.com');
    expect(sourceOf({ userAgent: SAFARI, referrerHost: 'dev.to' })).toBe('dev.to');
  });

  it('is a direct visit with no signal at all', () => {
    expect(sourceOf({ userAgent: SAFARI, referrerHost: null })).toBeNull();
  });

  it('labels known sources', () => {
    expect(sourceLabel('tiktok.com')).toBe('TikTok');
    expect(sourceLabel('dev.to')).toBe('dev.to');
  });
});

describe('shareUrl', () => {
  it('drops the source the visit arrived with and adds the destination', () => {
    expect(shareUrl('https://lenote.dev/article/a?utm_source=tiktok&fbclid=x&page=2#c', 'facebook'))
      .toBe('https://lenote.dev/article/a?page=2&utm_source=facebook');
  });
  it('leaves an untagged link when the destination is unknown', () => {
    expect(shareUrl('https://lenote.dev/article/a?ref=zalo')).toBe('https://lenote.dev/article/a');
  });
});
