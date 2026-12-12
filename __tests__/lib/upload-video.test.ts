import { describe, expect, it } from 'vitest';
import { isPlayableVideoSrc, isVideoFile, videoBlock } from '@/lib/upload-video';

describe('upload-video', () => {
  it('plays Lenote uploads and https files only', () => {
    expect(isPlayableVideoSrc('/uploads/videos/1700000000000-ab12cd.mp4')).toBe(true);
    expect(isPlayableVideoSrc('https://lenote.blob.core.windows.net/media/videos/x.webm')).toBe(true);
    expect(isPlayableVideoSrc('http://example.com/x.mp4')).toBe(false);
    expect(isPlayableVideoSrc('javascript:alert(1)')).toBe(false);
    expect(isPlayableVideoSrc('/uploads/videos/../../secret')).toBe(false);
    expect(isPlayableVideoSrc('https://x.com/a.mp4" onerror="alert(1)')).toBe(false);
  });

  it('writes a video block the viewer can read back', () => {
    expect(videoBlock('/uploads/videos/a.mp4')).toBe('<video src="/uploads/videos/a.mp4" controls></video>');
    expect(videoBlock('https://x.com/a"b.mp4')).toBe('<video src="https://x.com/a%22b.mp4" controls></video>');
  });

  it('takes the formats the server stores', () => {
    const f = (type: string) => new File([new Uint8Array(1)], 'v', { type });
    expect(isVideoFile(f('video/mp4'))).toBe(true);
    expect(isVideoFile(f('video/quicktime'))).toBe(true);
    expect(isVideoFile(f('video/webm'))).toBe(true);
    expect(isVideoFile(f('video/x-msvideo'))).toBe(false);
    expect(isVideoFile(f('image/png'))).toBe(false);
  });
});
