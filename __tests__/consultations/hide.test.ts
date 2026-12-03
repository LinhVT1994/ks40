import { describe, expect, it } from 'vitest';
import { canHideConsultation } from '@/features/consultations/lib/hide';

const now = new Date('2026-12-03T12:00:00Z');
const past = '2026-12-01T10:00:00Z';
const future = '2026-12-10T10:00:00Z';
const base = { status: 'CONFIRMED', endAt: past, paidAt: null, refundedAt: null, paymentReportedAt: null };

describe('canHideConsultation', () => {
  it('allows finished sessions and declined or cancelled bookings', () => {
    expect(canHideConsultation(base, now)).toBe(true);
    expect(canHideConsultation({ ...base, status: 'CANCELLED', endAt: future }, now)).toBe(true);
    expect(canHideConsultation({ ...base, status: 'DECLINED', endAt: future }, now)).toBe(true);
    expect(canHideConsultation({ ...base, status: 'PENDING' }, now)).toBe(true);
  });
  it('keeps upcoming bookings', () => {
    expect(canHideConsultation({ ...base, endAt: future }, now)).toBe(false);
    expect(canHideConsultation({ ...base, status: 'PENDING', endAt: future }, now)).toBe(false);
  });
  it('keeps bookings with money still in flight', () => {
    expect(canHideConsultation({ ...base, status: 'AWAITING_PAYMENT', paymentReportedAt: past }, now)).toBe(false);
    expect(canHideConsultation({ ...base, status: 'CANCELLED', paidAt: past }, now)).toBe(false);
    expect(canHideConsultation({ ...base, status: 'CANCELLED', paidAt: past, refundedAt: past }, now)).toBe(true);
    expect(canHideConsultation({ ...base, paidAt: past }, now)).toBe(true); // paid and held: done
  });
});
