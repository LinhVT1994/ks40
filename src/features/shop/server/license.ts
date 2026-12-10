import 'server-only';

import type { KeyObject } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { entitlements } from './core';
import { licenseExpiry, loadPrivateKey, publicKeyPem, signLicense, trialDaysLeft, type LicenseClaims } from '../lib/license';

let cached: KeyObject | null | undefined;

/** The Ed25519 key from LICENSE_SIGNING_KEY, or null when the server has none (licenses are then unsigned). */
export function licenseSigningKey(): KeyObject | null {
  if (cached === undefined) {
    const raw = process.env.LICENSE_SIGNING_KEY;
    cached = raw ? loadPrivateKey(raw) : null;
  }
  return cached;
}

export const licensePublicKey = () => {
  const key = licenseSigningKey();
  return key ? publicKeyPem(key) : null;
};

export type TrialInfo =
  | { status: 'active'; endsAt: string; daysLeft: number }
  | { status: 'ended'; endsAt: string }
  /** Another account already tried the product on this machine. */
  | { status: 'used_on_device' };

export type LicenseResult =
  | { found: false }
  | {
    found: true; product: string; buyUrl: string;
    /** owner: bought it (or sells it). trial: trying it. none: neither, see `trial` for why when the product has one. */
    access: 'owner' | 'trial' | 'none';
    owned: boolean;
    tier?: LicenseClaims['tier'];
    updatesUntil?: string;
    trial?: TrialInfo;
    /** When `license` stops working offline. */
    expiresAt?: string;
    license?: string | null;
  };

const isUniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

/** The member's trial of a product, started now if they never had one (and the machine never had one either). */
async function findOrStartTrial(productId: string, userId: string, days: number, now: number, device?: string) {
  const key = { productId_userId: { productId, userId } };
  const existing = await db.productTrial.findUnique({ where: key });
  if (existing) return existing;
  if (device && (await db.productTrial.findFirst({ where: { productId, device }, select: { id: true } }))) return 'used_on_device' as const;
  try {
    return await db.productTrial.create({ data: { productId, userId, device, startedAt: new Date(now), endsAt: new Date(now + days * 86_400_000) } });
  } catch (e) {
    // Two first runs at once: the other one started it.
    if (isUniqueViolation(e)) return db.productTrial.findUniqueOrThrow({ where: key });
    throw e;
  }
}

/**
 * Whether this user may use a product: a paid, unrefunded purchase, being its seller, or a running trial.
 * Drafts exist only for their seller; hidden products stay usable by their buyers but start no trials.
 */
export async function checkLicense(userId: string, slug: string, device?: string): Promise<LicenseResult> {
  const product = await db.product.findUnique({ where: { slug }, select: { id: true, slug: true, sellerId: true, status: true, trialDays: true } });
  if (!product || (product.status === 'DRAFT' && product.sellerId !== userId)) return { found: false };

  const now = Date.now();
  const base = { found: true as const, product: product.slug, buyUrl: `/shop/${product.slug}` };
  const issue = (claims: Omit<LicenseClaims, 'sub' | 'product' | 'iat'>) => {
    const key = licenseSigningKey();
    const full: LicenseClaims = { sub: userId, product: product.slug, iat: now, ...claims, ...(device && { device }) };
    return { expiresAt: new Date(full.exp).toISOString(), license: key ? signLicense(full, key) : null };
  };

  const ent = product.sellerId === userId ? ({ tier: 'FULL' } as const) : (await entitlements(userId, [product.id])).get(product.id);
  if (ent) {
    const updatesUntil = ent.tier === 'STANDARD' ? ent.since.toISOString() : undefined;
    return { ...base, access: 'owner', owned: true, tier: ent.tier, updatesUntil, ...issue({ tier: ent.tier, updatesUntil, exp: licenseExpiry(now) }) };
  }

  if (!product.trialDays || product.status !== 'PUBLISHED') return { ...base, access: 'none', owned: false };
  const trial = await findOrStartTrial(product.id, userId, product.trialDays, now, device);
  if (trial === 'used_on_device') return { ...base, access: 'none', owned: false, trial: { status: 'used_on_device' } };
  if (trial.endsAt.getTime() <= now) return { ...base, access: 'none', owned: false, trial: { status: 'ended', endsAt: trial.endsAt.toISOString() } };
  return {
    ...base, access: 'trial', owned: false, tier: 'TRIAL',
    trial: { status: 'active', endsAt: trial.endsAt.toISOString(), daysLeft: trialDaysLeft(trial.endsAt, now) },
    ...issue({ tier: 'TRIAL', exp: licenseExpiry(now, trial.endsAt) }),
  };
}
