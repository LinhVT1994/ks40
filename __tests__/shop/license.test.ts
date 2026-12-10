import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { LICENSE_TTL_MS, licenseExpiry, loadPrivateKey, parseDevice, trialDaysLeft, publicKeyPem, signLicense, verifyLicense, type LicenseClaims } from '@/features/shop/lib/license';

const { privateKey } = generateKeyPairSync('ed25519');
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const pub = publicKeyPem(privateKey);
const now = 1_800_000_000_000;
const claims = (over: Partial<LicenseClaims> = {}): LicenseClaims =>
  ({ sub: 'u1', product: 'autocad-mcp', tier: 'FULL', iat: now, exp: now + 1000, ...over });

describe('license signing', () => {
  it('round-trips a genuine license', () => {
    const lic = signLicense(claims(), privateKey);
    expect(lic.startsWith('lic1.')).toBe(true);
    expect(verifyLicense(lic, pub, { product: 'autocad-mcp', now })).toEqual({ ok: true, claims: claims() });
  });

  it('rejects tampering, another key, expiry and the wrong product', () => {
    const lic = signLicense(claims(), privateKey);
    const [p, , sig] = lic.split('.');
    const forged = `${p}.${Buffer.from(JSON.stringify(claims({ tier: 'FULL', exp: now + 9e12 }))).toString('base64url')}.${sig}`;
    expect(verifyLicense(forged, pub, { product: 'autocad-mcp', now })).toMatchObject({ ok: false, reason: 'signature' });
    const other = publicKeyPem(generateKeyPairSync('ed25519').privateKey);
    expect(verifyLicense(lic, other, { product: 'autocad-mcp', now })).toMatchObject({ ok: false, reason: 'signature' });
    expect(verifyLicense(lic, pub, { product: 'autocad-mcp', now: now + 1000 })).toMatchObject({ ok: false, reason: 'expired' });
    expect(verifyLicense(lic, pub, { product: 'revit-mcp', now })).toMatchObject({ ok: false, reason: 'product' });
    expect(verifyLicense('garbage', pub, { product: 'autocad-mcp', now })).toMatchObject({ ok: false, reason: 'malformed' });
  });

  it('binds to a device when one was given', () => {
    const lic = signLicense(claims({ device: 'pc-1' }), privateKey);
    expect(verifyLicense(lic, pub, { product: 'autocad-mcp', device: 'pc-1', now }).ok).toBe(true);
    expect(verifyLicense(lic, pub, { product: 'autocad-mcp', device: 'pc-2', now })).toMatchObject({ ok: false, reason: 'device' });
    expect(verifyLicense(lic, pub, { product: 'autocad-mcp', now })).toMatchObject({ ok: false, reason: 'device' });
  });

  it('loads the key from PEM, escaped PEM or base64', () => {
    for (const raw of [pem, pem.replace(/\n/g, '\\n'), Buffer.from(pem).toString('base64')]) {
      expect(publicKeyPem(loadPrivateKey(raw))).toBe(pub);
    }
    const rsa = generateKeyPairSync('rsa', { modulusLength: 1024 }).privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    expect(() => loadPrivateKey(rsa)).toThrow(/Ed25519/);
  });
});

describe('parseDevice', () => {
  it('accepts short ids and rejects odd ones', () => {
    expect(parseDevice(undefined)).toBeUndefined();
    expect(parseDevice('  ')).toBeUndefined();
    expect(parseDevice(' a1:b2-c3_d.4 ')).toBe('a1:b2-c3_d.4');
    expect(parseDevice('a b')).toBeNull();
    expect(parseDevice('x'.repeat(129))).toBeNull();
  });
});

describe('trials', () => {
  it('caps a trial license at the end of the trial', () => {
    expect(licenseExpiry(now)).toBe(now + LICENSE_TTL_MS);
    expect(licenseExpiry(now, new Date(now + 3600_000))).toBe(now + 3600_000);
    expect(licenseExpiry(now, new Date(now + 30 * 86_400_000))).toBe(now + LICENSE_TTL_MS);
  });

  it('counts days left rounded up', () => {
    expect(trialDaysLeft(new Date(now + 3 * 3600_000), now)).toBe(1);
    expect(trialDaysLeft(new Date(now + 7 * 86_400_000), now)).toBe(7);
    expect(trialDaysLeft(new Date(now - 1), now)).toBe(0);
  });

  it('a trial license stops working when the trial ends', () => {
    const lic = signLicense(claims({ tier: 'TRIAL', exp: licenseExpiry(now, new Date(now + 5000)) }), privateKey);
    expect(verifyLicense(lic, pub, { product: 'autocad-mcp', now: now + 4999 })).toMatchObject({ ok: true, claims: { tier: 'TRIAL' } });
    expect(verifyLicense(lic, pub, { product: 'autocad-mcp', now: now + 5000 })).toMatchObject({ ok: false, reason: 'expired' });
  });
});
