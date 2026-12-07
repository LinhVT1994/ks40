import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/lib/notifications', () => ({ createNotificationAction: vi.fn() }));
vi.mock('@/lib/rate-limit', () => ({ allowApiRequest: vi.fn().mockResolvedValue(true) }));
vi.mock('@/lib/azure-storage', () => ({
  isAzureConfigured: () => true, uploadToAzure: vi.fn(), azureContainerUrl: () => 'https://lenote.blob.core.windows.net/uploads',
}));
import { cleanImages, readableSpaces } from '@/features/community/server/community';

describe('feed: who reads what', () => {
  it('lets a visitor read live channels only', () => {
    expect(readableSpaces(null)).toEqual({ archived: false, OR: [{ kind: 'CHANNEL' }] });
  });
  it('adds the groups a member belongs to', () => {
    expect(readableSpaces({ id: 'u1' })).toEqual({
      archived: false,
      OR: [{ kind: 'CHANNEL' }, { kind: 'GROUP', members: { some: { userId: 'u1' } } }],
    });
  });
});

describe('feed: post images', () => {
  it('keeps images Lenote stores, up to four', () => {
    const urls = ['/uploads/a.png', '/uploads/b.webp', '/uploads/c.jpg', '/uploads/d.gif', '/uploads/e.png'];
    expect(cleanImages(urls)).toEqual(urls.slice(0, 4));
    expect(cleanImages(undefined)).toEqual([]);
  });
  it('accepts images in Lenote\'s Azure container', () => {
    const url = 'https://lenote.blob.core.windows.net/uploads/images/1765-abc123.png';
    expect(cleanImages([url])).toEqual([url]);
  });
  it('refuses other Azure containers and other folders', () => {
    expect(cleanImages(['https://other.blob.core.windows.net/uploads/images/x.png'])).toBeNull();
    expect(cleanImages(['https://lenote.blob.core.windows.net/uploads/videos/x.mp4'])).toBeNull();
  });
  it('refuses outside links and path tricks', () => {
    expect(cleanImages(['https://evil.example/x.png'])).toBeNull();
    expect(cleanImages(['/uploads/../secret'])).toBeNull();
    expect(cleanImages('nope')).toBeNull();
  });
});
