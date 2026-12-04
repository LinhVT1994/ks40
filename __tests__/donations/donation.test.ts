import { describe, expect, it } from 'vitest';
import { checkDonationAmount, DONATION_MAX, DONATION_MIN } from '@/features/donations/lib/donation';
import { generatePaymentCode } from '@/features/consultations/lib/payment';

describe('checkDonationAmount', () => {
  it('accepts whole thousands between the limits', () => {
    expect(checkDonationAmount(DONATION_MIN)).toEqual({ ok: true, amount: DONATION_MIN });
    expect(checkDonationAmount(50_000)).toEqual({ ok: true, amount: 50_000 });
    expect(checkDonationAmount(DONATION_MAX)).toEqual({ ok: true, amount: DONATION_MAX });
  });
  it('rejects amounts out of range, fractional or not rounded to a thousand', () => {
    for (const v of [0, -1000, DONATION_MIN - 1000, DONATION_MAX + 1000, 15_500, 20_000.5, NaN, 'abc']) {
      expect(checkDonationAmount(v).ok).toBe(false);
    }
  });
});

describe('donation payment code', () => {
  it('starts with LD and has 6 more letters or digits', () => {
    expect(generatePaymentCode(max => max - 1, 'LD')).toMatch(/^LD[A-Z2-9]{6}$/);
  });
});
