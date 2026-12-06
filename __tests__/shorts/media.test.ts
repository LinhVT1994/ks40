import { describe, expect, it } from 'vitest';
import { isUploadedUrl, shortPoster } from '@/features/shorts/media';

describe('isUploadedUrl', () => {
  it.each([
    ['/uploads/videos/1765000000000-abc123.mp4', 'videos'],
    ['/uploads/videos/1765000000000-abc123.webm', 'videos'],
    ['https://lenote.blob.core.windows.net/uploads/videos/1765-ab.mp4', 'videos'],
    ['/uploads/images/1765000000000-abc123.jpg', 'images'],
    ['https://lenote.blob.core.windows.net/uploads/images/1765-ab.jpg', 'images'],
  ] as const)('accepts %s', (url, kind) => expect(isUploadedUrl(url, kind)).toBe(true));

  it.each([
    ['https://evil.com/uploads/videos/a.mp4', 'videos'],
    ['http://lenote.blob.core.windows.net/uploads/videos/a.mp4', 'videos'],
    ['https://lenote.blob.core.windows.net.evil.com/uploads/videos/a.mp4', 'videos'],
    ['/uploads/videos/../files/secret.pdf', 'videos'],
    ['/uploads/files/a.mp4', 'videos'],
    ['/uploads/images/a.jpg', 'videos'],
    ['javascript:alert(1)', 'videos'],
  ] as const)('rejects %s', (url, kind) => expect(isUploadedUrl(url, kind)).toBe(false));
});

describe('shortPoster', () => {
  it('prefers the uploaded poster, then the YouTube thumbnail', () => {
    expect(shortPoster({ youtubeId: null, videoUrl: '/uploads/videos/a.mp4', posterUrl: '/uploads/images/a.jpg' })).toBe('/uploads/images/a.jpg');
    expect(shortPoster({ youtubeId: 'dQw4w9WgXcQ', videoUrl: null, posterUrl: null })).toContain('i.ytimg.com/vi/dQw4w9WgXcQ');
    expect(shortPoster({ youtubeId: null, videoUrl: '/uploads/videos/a.mp4', posterUrl: null })).toBeNull();
  });
});
