import { createPrivateKey, createPublicKey, sign, verify, type KeyObject } from 'node:crypto';

/**
 * Signed licenses for products that run outside Lenote (an AutoCAD MCP server, a Revit add-in...).
 * The product asks GET /api/shop/license with the buyer's token and keeps the license it gets back;
 * it checks the Ed25519 signature with Lenote's public key, so it keeps working offline until `exp`.
 *
 * Format: `lic1.<base64url(JSON claims)>.<base64url(signature)>`; the signature covers `lic1.<claims>`.
 */
export const LICENSE_PREFIX = 'lic1';
/** How long a license works offline before the product must ask again. */
export const LICENSE_TTL_MS = 7 * 24 * 3600_000;
export const DEVICE_MAX = 128;

export type LicenseClaims = {
  /** Lenote user id of the buyer. */
  sub: string;
  /** Product slug, e.g. "autocad-mcp". */
  product: string;
  /** FULL: every version. STANDARD: versions released up to `updatesUntil`. TRIAL: everything, until the trial ends (`exp`). */
  tier: 'FULL' | 'STANDARD' | 'TRIAL';
  /** STANDARD only: ISO date of the purchase; later releases are not included. */
  updatesUntil?: string;
  /** Optional machine id the product sent; the license is only good on that machine. */
  device?: string;
  /** Issued at / expires at, in ms since epoch. */
  iat: number;
  exp: number;
};

/** The device id a product sent, trimmed, or null when it is unusable. Empty means none. */
export function parseDevice(raw: string | null | undefined): string | null | undefined {
  const d = raw?.trim();
  if (!d) return undefined;
  return d.length <= DEVICE_MAX && /^[\w.:-]+$/.test(d) ? d : null;
}

/** Accepts a PKCS#8 PEM, with real or escaped newlines, or that PEM base64-encoded on one line (handy in .env). */
export function loadPrivateKey(raw: string): KeyObject {
  const pem = raw.includes('BEGIN') ? raw.replace(/\\n/g, '\n') : Buffer.from(raw, 'base64').toString('utf8');
  const key = createPrivateKey(pem);
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('License signing key must be Ed25519');
  return key;
}

export const publicKeyPem = (privateKey: KeyObject) => createPublicKey(privateKey).export({ type: 'spki', format: 'pem' }).toString();

/** When a license issued now stops working offline: after the usual TTL, or when the trial ends if sooner. */
export const licenseExpiry = (now: number, trialEndsAt?: Date) => Math.min(now + LICENSE_TTL_MS, trialEndsAt?.getTime() ?? Infinity);

/** Whole days left in a trial, rounded up, so "ends in 3 hours" reads as 1 day. */
export const trialDaysLeft = (endsAt: Date, now: number) => Math.max(0, Math.ceil((endsAt.getTime() - now) / 86_400_000));

export function signLicense(claims: LicenseClaims, privateKey: KeyObject): string {
  const head = `${LICENSE_PREFIX}.${Buffer.from(JSON.stringify(claims)).toString('base64url')}`;
  return `${head}.${sign(null, Buffer.from(head), privateKey).toString('base64url')}`;
}

export type LicenseCheck =
  | { ok: true; claims: LicenseClaims }
  | { ok: false; reason: 'malformed' | 'signature' | 'expired' | 'product' | 'device' };

/** What a product does with a license it stored: genuine, unexpired, for this product (and this machine, if bound). */
export function verifyLicense(
  license: string,
  publicKey: KeyObject | string,
  expect: { product: string; device?: string; now?: number },
): LicenseCheck {
  const parts = license.trim().split('.');
  if (parts.length !== 3 || parts[0] !== LICENSE_PREFIX) return { ok: false, reason: 'malformed' };
  const [, body, sig] = parts;
  const key = typeof publicKey === 'string' ? createPublicKey(publicKey) : publicKey;
  let good = false;
  try { good = verify(null, Buffer.from(`${LICENSE_PREFIX}.${body}`), key, Buffer.from(sig, 'base64url')); } catch { good = false; }
  if (!good) return { ok: false, reason: 'signature' };
  let claims: LicenseClaims;
  try { claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch { return { ok: false, reason: 'malformed' }; }
  if (typeof claims.exp !== 'number' || claims.exp <= (expect.now ?? Date.now())) return { ok: false, reason: 'expired' };
  if (claims.product !== expect.product) return { ok: false, reason: 'product' };
  if (claims.device && claims.device !== expect.device) return { ok: false, reason: 'device' };
  return { ok: true, claims };
}
