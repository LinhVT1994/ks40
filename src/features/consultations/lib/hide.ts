/** Fields a hide decision needs; works for DB rows and list items alike. */
type Hideable = { status: string; endAt: Date | string; paidAt: Date | string | null; refundedAt: Date | string | null; paymentReportedAt: Date | string | null };

/**
 * A booking can leave someone's own list once it is over (ended, declined or cancelled) and no money
 * is still in flight: not a reported transfer awaiting the admin, nor a paid session awaiting its refund.
 */
export function canHideConsultation(c: Hideable, now = new Date()): boolean {
  const over = new Date(c.endAt).getTime() <= now.getTime() || c.status === 'DECLINED' || c.status === 'CANCELLED';
  if (!over) return false;
  if (c.status === 'AWAITING_PAYMENT' && c.paymentReportedAt) return false;
  if (c.status !== 'CONFIRMED' && c.paidAt && !c.refundedAt) return false;
  return true;
}
