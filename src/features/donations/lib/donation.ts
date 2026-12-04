/* Donation limits and presets. Pure — safe on server and client. */

export const DONATION_MIN = 10_000;
export const DONATION_MAX = 5_000_000;
export const DONATION_PRESETS = [20_000, 50_000, 100_000, 200_000] as const;
export const DONATION_MESSAGE_MAX = 300;
/** An unreported donation is dropped after this long; a late transfer can still be matched by an admin. */
export const DONATION_HOLD_HOURS = 24;
/** Donations a reader may leave waiting for payment at once. */
export const MAX_OPEN_DONATIONS = 3;

/** A whole number of thousands between the limits, or an error to show. */
export function checkDonationAmount(input: unknown): { ok: true; amount: number } | { ok: false; error: string } {
  const amount = Number(input);
  if (!Number.isInteger(amount) || amount < DONATION_MIN || amount > DONATION_MAX) {
    return { ok: false, error: `Số tiền từ ${DONATION_MIN.toLocaleString('vi-VN')}đ đến ${DONATION_MAX.toLocaleString('vi-VN')}đ` };
  }
  if (amount % 1000 !== 0) return { ok: false, error: 'Số tiền làm tròn tới hàng nghìn' };
  return { ok: true, amount };
}
