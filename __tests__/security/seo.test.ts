import { expect, it, vi } from 'vitest';
vi.mock('@/features/shop/server/categories', () => ({ getVisibleCategories: vi.fn().mockResolvedValue([{ slug: 'mcp' }, { slug: 'template' }]) }));
vi.mock('@/lib/db', () => ({ db: {
  article: { findMany: vi.fn().mockResolvedValue([]) }, topic: { findMany: vi.fn().mockResolvedValue([]) },
  glossaryTerm: { findMany: vi.fn().mockResolvedValue([{ slug: 'published-term', updatedAt: new Date(0) }]) },
  user: { findMany: vi.fn().mockResolvedValue([]) },
  prompt: { findMany: vi.fn().mockResolvedValue([{ slug: 'review-code', updatedAt: new Date(0) }]) },
  promptTask: { findMany: vi.fn().mockResolvedValue([{ slug: 'code' }]) },
  feedSpace: { findMany: vi.fn().mockResolvedValue([{ slug: 'chung' }]) },
  feedPost: { findMany: vi.fn().mockResolvedValue([]) },
  product: { findMany: vi.fn().mockResolvedValue([{ slug: 'revit-mcp', category: 'mcp', updatedAt: new Date(0) }]) },
} }));
import { db } from '@/lib/db';
import sitemap from '@/app/sitemap';
import robots from '@/app/robots';
import { GET as seed } from '@/app/api/seed-dummy/route';
import { SITE_URL } from '@/lib/seo';

it('only requests published glossary terms and excludes auth pages from sitemap', async () => {
  const map = await sitemap();
  expect(db.glossaryTerm.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { status: 'PUBLISHED' } }));
  expect(map.map(entry => entry.url)).toContain(`${SITE_URL}/glossary/published-term`);
  expect(map.map(entry => entry.url)).not.toContain(`${SITE_URL}/login`);
  expect(map.map(entry => entry.url)).not.toContain(`${SITE_URL}/register`);
  expect(map.find(entry => entry.url === SITE_URL)?.lastModified).toBeUndefined();
  // Shop categories with a product in them, not the empty ones.
  expect(map.map(entry => entry.url)).toContain(`${SITE_URL}/shop?category=mcp`);
  expect(map.map(entry => entry.url)).not.toContain(`${SITE_URL}/shop?category=template`);
});
it('lists the shop and only products on sale', async () => {
  const map = await sitemap();
  expect(db.product.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { status: 'PUBLISHED', seller: { status: 'ACTIVE', canSell: true } } }));
  expect(map.map(entry => entry.url)).toEqual(expect.arrayContaining([`${SITE_URL}/shop`, `${SITE_URL}/shop/revit-mcp`]));
});
it('lists the prompt library and only published prompts', async () => {
  const map = await sitemap();
  expect(db.prompt.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { status: 'PUBLISHED' } }));
  expect(map.map(entry => entry.url)).toEqual(expect.arrayContaining([`${SITE_URL}/tools/prompts`, `${SITE_URL}/tools/prompts/review-code`, `${SITE_URL}/tools/prompts?task=code`]));
});
it('leaves Cộng đồng out while it is hidden', async () => {
  const map = await sitemap();
  expect(map.some(entry => entry.url.includes('/community'))).toBe(false);
});
it('lists public feed channels, never groups', async () => {
  vi.stubEnv('NEXT_PUBLIC_COMMUNITY', '1');
  const map = await sitemap();
  vi.unstubAllEnvs();
  expect(db.feedSpace.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ kind: 'CHANNEL', archived: false }) }));
  expect(map.map(entry => entry.url)).toEqual(expect.arrayContaining([`${SITE_URL}/community`, `${SITE_URL}/community/chung`]));
});
it('does not block search crawling before crawlers can see noindex', () => {
  expect(JSON.stringify(robots().rules)).not.toContain('/search');
  expect(robots().sitemap).toBe(`${SITE_URL}/sitemap.xml`);
});
it('never executes the former public data seeder', () => {
  expect(seed().status).toBe(404);
});
