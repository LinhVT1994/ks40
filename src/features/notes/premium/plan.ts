/*
 * Sổ note Premium: what it costs, how long it runs and what Free keeps. Pure: safe on the server, the client and in
 * auth.ts.
 *
 * Free (any member): the first board ("/notes/board", one page) and the whole notebook. Premium: more boards, status
 * and calendar boards, more pages on a board, and sticky notes on every Lenote page. Role PREMIUM and ADMIN have it
 * for good; anyone else has it while User.notesPremiumUntil is ahead.
 */

export type NotesPlanKey = 'MONTH' | 'YEAR';

export const NOTES_PLANS: Record<NotesPlanKey, { name: string; price: number; days: number; per: string }> = {
  MONTH: { name: 'Tháng', price: 49_000, days: 30, per: '/tháng' },
  YEAR: { name: 'Năm', price: 490_000, days: 365, per: '/năm' },
};

export const isNotesPlan = (v: unknown): v is NotesPlanKey => v === 'MONTH' || v === 'YEAR';

/** An order nobody reported a transfer for is dropped after this long; a late transfer can still be matched by an admin. */
export const NOTES_ORDER_HOLD_HOURS = 24;
/** Orders a member may leave waiting for payment at once. */
export const MAX_OPEN_NOTES_ORDERS = 2;

/** The one board a Free member writes on: their first board's first page. */
export const FREE_BOARD_PATH = '/notes/board';

const DAY = 86_400_000;

/** Whether this member has Premium now: for good by role, or until their paid time runs out. */
export function isNotesPremium(user: { role?: string | null; notesPremiumUntil?: Date | string | null } | null | undefined, now = new Date()): boolean {
  if (!user) return false;
  if (user.role === 'PREMIUM' || user.role === 'ADMIN') return true;
  if (!user.notesPremiumUntil) return false;
  const until = new Date(user.notesPremiumUntil);
  return !Number.isNaN(until.getTime()) && until.getTime() > now.getTime();
}

/** When Premium runs to after paying for a plan: on from the end still ahead, or from now once it has run out. */
export function extendNotesPremium(current: Date | null | undefined, plan: NotesPlanKey, now = new Date()): Date {
  const from = current && current.getTime() > now.getTime() ? current.getTime() : now.getTime();
  return new Date(from + NOTES_PLANS[plan].days * DAY);
}

/** What a year saves against twelve months, in months' prices (490k against 12 × 49k: two months). */
export const yearSavesMonths = () => Math.round((NOTES_PLANS.MONTH.price * 12 - NOTES_PLANS.YEAR.price) / NOTES_PLANS.MONTH.price);

/** Whether a member may stick notes on this page (a canonical path, "/notes/board" on either host). */
export const mayStickOn = (path: string, premium: boolean) => premium || path === FREE_BOARD_PATH;

/** Whether a member may open this board ("" is the first one): Free opens only their first. */
export const mayOpenBoard = (boardId: string, premium: boolean) => premium || boardId === '';
