import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/auth', () => ({ auth: vi.fn() }));
vi.mock('@/lib/notifications', () => ({ createNotificationAction: vi.fn() }));
vi.mock('@/lib/email', () => ({ sendConsultationEmail: vi.fn() }));
vi.mock('@/lib/db', () => ({ db: { orderItem: { findMany: vi.fn() }, productTrial: { findUnique: vi.fn() }, productFile: { findUnique: vi.fn() } } }));

import { auth } from '@/auth';
import { db } from '@/lib/db';
import { authorizeProductFile } from '@/features/shop/server/core';
import { trialState } from '@/features/shop/lib/product';

type Fn = ReturnType<typeof vi.fn>;
const d = db as unknown as Record<string, Record<string, Fn>>;
const as = (id: string | null) => (auth as unknown as Fn).mockResolvedValue(id ? { user: { id } } : null);
const product = { id: 'p', sellerId: 'seller', status: 'PUBLISHED', trialDays: 7 as number | null, seller: { status: 'ACTIVE', canSell: true } };
const file = (over: object = {}, p: object = {}) => d.productFile.findUnique.mockResolvedValue({ id: 'f', createdAt: new Date('2026-01-01'), removedAt: null, ...over, product: { ...product, ...p } });
const allowed = async () => !!(await authorizeProductFile('f'));
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000);

beforeEach(() => {
  vi.clearAllMocks();
  d.orderItem.findMany.mockResolvedValue([]);
  d.productTrial.findUnique.mockResolvedValue(null);
  file();
  as('me');
});

describe('downloading a product before buying it', () => {
  it('lets a signed-in member download when there is a trial, before and during it', async () => {
    expect(await allowed()).toBe(true);
    d.productTrial.findUnique.mockResolvedValue({ endsAt: inDays(3) });
    expect(await allowed()).toBe(true);
  });
  it('refuses guests, ended trials and products without a trial', async () => {
    as(null);
    expect(await allowed()).toBe(false);
    as('me');
    d.productTrial.findUnique.mockResolvedValue({ endsAt: inDays(-1) });
    expect(await allowed()).toBe(false);
    d.productTrial.findUnique.mockResolvedValue(null);
    file({}, { trialDays: null });
    expect(await allowed()).toBe(false);
  });
  it('refuses products not on sale and files taken out of the latest set', async () => {
    for (const p of [{ status: 'DRAFT' }, { status: 'HIDDEN' }, { seller: { status: 'ACTIVE', canSell: false } }, { seller: { status: 'BANNED', canSell: true } }]) {
      file({}, p);
      expect(await allowed()).toBe(false);
    }
    file({ removedAt: new Date() });
    expect(await allowed()).toBe(false);
  });
  it('keeps the buyer rules: a Standard buyer gets no newer file through the trial', async () => {
    d.orderItem.findMany.mockResolvedValue([{ productId: 'p', tier: 'STANDARD', price: 1, order: { createdAt: new Date('2025-12-01') } }]);
    expect(await allowed()).toBe(false);
    d.productTrial.findUnique.mockResolvedValue({ endsAt: inDays(-1) });
    d.orderItem.findMany.mockResolvedValue([{ productId: 'p', tier: 'FULL', price: 1, order: { createdAt: new Date('2025-12-01') } }]);
    expect(await allowed()).toBe(true);
  });
});

it('trialState', () => {
  const p = { trialDays: 7, onSale: true };
  expect(trialState(p, false, null)).toBe('login');
  expect(trialState(p, true, null)).toBe('ready');
  expect(trialState(p, true, inDays(1))).toBe('active');
  expect(trialState(p, true, inDays(-1))).toBe('ended');
  expect(trialState({ ...p, onSale: false }, true, null)).toBeNull();
});
