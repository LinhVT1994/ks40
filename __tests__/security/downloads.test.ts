import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('@/auth', () => ({ auth: vi.fn() }));
vi.mock('@/lib/private-files', () => ({ downloadStoredFile: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/notifications', () => ({ createNotificationAction: vi.fn() }));
vi.mock('@/lib/email', () => ({ sendConsultationEmail: vi.fn() }));
vi.mock('@/lib/db', () => ({ db: { resource: { findUnique: vi.fn() }, sharedFile: { findUnique: vi.fn() }, productFile: { findUnique: vi.fn() }, orderItem: { findMany: vi.fn() } } }));
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { downloadStoredFile } from '@/lib/private-files';
import { GET } from '@/app/api/download/[kind]/[id]/route';
const request = (kind = 'resource') => GET(new Request('https://example.test'), { params: Promise.resolve({ kind, id: 'file1' }) });
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(auth).mockResolvedValue(null as never);
  vi.mocked(downloadStoredFile).mockResolvedValue(new Response('file'));
});
describe('download authorization at the byte-serving endpoint', () => {
  it.each(['MEMBERS', 'PREMIUM', 'PRIVATE'])('denies guests for %s', async audience => {
    vi.mocked(db.resource.findUnique).mockResolvedValue({ article: { audience, status: 'PUBLISHED' } } as never);
    expect((await request()).status).toBe(404);
    expect(downloadStoredFile).not.toHaveBeenCalled();
  });
  it('denies published premium files to regular members', async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1', role: 'MEMBER' } } as never);
    vi.mocked(db.resource.findUnique).mockResolvedValue({ article: { audience: 'PREMIUM', status: 'PUBLISHED' } } as never);
    expect((await request()).status).toBe(404);
  });
  it('denies public files belonging to drafts', async () => {
    vi.mocked(db.resource.findUnique).mockResolvedValue({ article: { audience: 'PUBLIC', status: 'DRAFT' } } as never);
    expect((await request()).status).toBe(404);
  });
  it('serves published public files', async () => {
    vi.mocked(db.resource.findUnique).mockResolvedValue({ article: { audience: 'PUBLIC', status: 'PUBLISHED' } } as never);
    expect((await request()).status).toBe(200);
    expect(downloadStoredFile).toHaveBeenCalledOnce();
  });
  it('checks package expiry even for a previously copied URL', async () => {
    vi.mocked(db.sharedFile.findUnique).mockResolvedValue({ package: { audience: 'PUBLIC', expiresAt: new Date(0) } } as never);
    expect((await request('shared')).status).toBe(404);
    expect(downloadStoredFile).not.toHaveBeenCalled();
  });
  it('checks shared-package audience', async () => {
    vi.mocked(db.sharedFile.findUnique).mockResolvedValue({ package: { audience: 'PRIVATE', expiresAt: null } } as never);
    expect((await request('shared')).status).toBe(404);
  });
  it('rejects unknown download kinds', async () => {
    expect((await request('unknown')).status).toBe(404);
  });
});

describe('product downloads', () => {
  const uploaded = new Date('2026-12-01T10:00:00Z');
  const file = { id: 'f1', name: 'mcp.zip', url: 'private:products/x.zip', createdAt: uploaded, product: { id: 'p1', sellerId: 'seller' } };
  const bought = (tier: 'FULL' | 'STANDARD', orderedAt = '2026-12-02T00:00:00Z') => [{ productId: 'p1', tier, price: 99000, order: { createdAt: new Date(orderedAt) } }];
  const get = () => GET(new Request('http://x'), { params: Promise.resolve({ kind: 'product', id: 'f1' }) });
  beforeEach(() => {
    vi.mocked(db.productFile.findUnique).mockResolvedValue(file as never);
    vi.mocked(db.orderItem.findMany).mockResolvedValue([] as never);
  });

  it('refuses anonymous visitors and people who have not bought it', async () => {
    expect((await get()).status).toBe(404);
    vi.mocked(auth).mockResolvedValue({ user: { id: 'stranger', role: 'MEMBER' } } as never);
    expect((await get()).status).toBe(404);
    expect(downloadStoredFile).not.toHaveBeenCalled();
  });

  it('serves buyers with a paid order and the seller', async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: 'buyer', role: 'MEMBER' } } as never);
    vi.mocked(db.orderItem.findMany).mockResolvedValue(bought('FULL') as never);
    expect((await get()).status).toBe(200);
    expect(vi.mocked(db.orderItem.findMany).mock.calls[0][0]).toMatchObject({ where: { order: { buyerId: 'buyer', status: 'PAID' } } });
    vi.mocked(db.orderItem.findMany).mockResolvedValue([] as never);
    vi.mocked(auth).mockResolvedValue({ user: { id: 'seller', role: 'MEMBER' } } as never);
    expect((await get()).status).toBe(200);
  });

  it('makes admins buy like everyone else', async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: 'admin', role: 'ADMIN' } } as never);
    expect((await get()).status).toBe(404);
    vi.mocked(db.orderItem.findMany).mockResolvedValue(bought('FULL') as never);
    expect((await get()).status).toBe(200);
  });

  it('gives Standard buyers only files uploaded before they ordered', async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: 'buyer', role: 'MEMBER' } } as never);
    vi.mocked(db.orderItem.findMany).mockResolvedValue(bought('STANDARD', '2026-12-02T00:00:00Z') as never);
    expect((await get()).status).toBe(200);
    vi.mocked(db.orderItem.findMany).mockResolvedValue(bought('STANDARD', '2026-11-30T00:00:00Z') as never);
    expect((await get()).status).toBe(404);
    // An upgrade (a Full line in a later order) unlocks the update.
    vi.mocked(db.orderItem.findMany).mockResolvedValue([...bought('STANDARD', '2026-11-30T00:00:00Z'), ...bought('FULL', '2026-12-03T00:00:00Z')] as never);
    expect((await get()).status).toBe(200);
  });
});
