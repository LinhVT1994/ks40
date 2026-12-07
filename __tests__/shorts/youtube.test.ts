import { describe, expect, it } from 'vitest';
import { parseYouTubeId, youTubeEmbed } from '@/features/shorts/youtube';

describe('parseYouTubeId', () => {
  const id = 'dQw4w9WgXcQ';
  it.each([
    `https://www.youtube.com/shorts/${id}`,
    `https://youtube.com/shorts/${id}?feature=share`,
    `youtube.com/shorts/${id}`,
    `https://m.youtube.com/watch?v=${id}&t=10s`,
    `https://www.youtube.com/watch?v=${id}`,
    `https://youtu.be/${id}?si=abc`,
    `https://www.youtube.com/embed/${id}`,
    `https://www.youtube-nocookie.com/embed/${id}?autoplay=1`,
    `https://www.youtube.com/live/${id}`,
    ` ${id} `,
  ])('reads %s', url => expect(parseYouTubeId(url)).toBe(id));

  it.each([
    '',
    'hello',
    'https://vimeo.com/123456',
    'https://www.youtube.com/@lenote',
    'https://www.youtube.com/watch?v=short',
    'https://evil.com/shorts/dQw4w9WgXcQ',
  ])('rejects %s', url => expect(parseYouTubeId(url)).toBeNull());
});

describe('youTubeEmbed', () => {
  it('loops the one video and can start muted', () => {
    const url = new URL(youTubeEmbed('dQw4w9WgXcQ', { muted: true }));
    expect(url.hostname).toBe('www.youtube-nocookie.com');
    expect(url.searchParams.get('mute')).toBe('1');
    expect(url.searchParams.get('playlist')).toBe('dQw4w9WgXcQ');
  });
});
