import { describe, expect, it } from 'vitest';
import {
  FREE_BOARD_PATH, NOTES_PLANS, extendNotesPremium, isNotesPlan, isNotesPremium, mayOpenBoard, mayStickOn, yearSavesMonths,
} from '@/features/notes/premium/plan';
import { generatePaymentCode } from '@/features/consultations/lib/payment';

const DAY = 86_400_000;
const now = new Date('2026-12-10T12:00:00Z');

describe('Sổ note Premium prices', () => {
  it('a month is 49.000đ for 30 days, a year 490.000đ for 365', () => {
    expect(NOTES_PLANS.MONTH).toMatchObject({ price: 49_000, days: 30 });
    expect(NOTES_PLANS.YEAR).toMatchObject({ price: 490_000, days: 365 });
  });
  it('a year saves two months', () => {
    expect(yearSavesMonths()).toBe(2);
  });
  it('knows its plans and nothing else', () => {
    expect(isNotesPlan('MONTH')).toBe(true);
    expect(isNotesPlan('YEAR')).toBe(true);
    for (const v of ['month', 'WEEK', '', null, undefined, 1]) expect(isNotesPlan(v)).toBe(false);
  });
  it('orders are paid with an LP code', () => {
    expect(generatePaymentCode(max => max - 1, 'LP')).toMatch(/^LP[A-Z2-9]{6}$/);
  });
});

describe('extendNotesPremium', () => {
  it('starts from now without Premium', () => {
    expect(extendNotesPremium(null, 'MONTH', now).getTime()).toBe(now.getTime() + 30 * DAY);
    expect(extendNotesPremium(undefined, 'YEAR', now).getTime()).toBe(now.getTime() + 365 * DAY);
  });
  it('starts from now once Premium has run out', () => {
    const past = new Date(now.getTime() - 5 * DAY);
    expect(extendNotesPremium(past, 'MONTH', now).getTime()).toBe(now.getTime() + 30 * DAY);
  });
  it('carries on from the end still ahead, so no paid day is lost', () => {
    const ahead = new Date(now.getTime() + 10 * DAY);
    expect(extendNotesPremium(ahead, 'MONTH', now).getTime()).toBe(ahead.getTime() + 30 * DAY);
    expect(extendNotesPremium(ahead, 'YEAR', now).getTime()).toBe(ahead.getTime() + 365 * DAY);
  });
  it('two months in a row add up', () => {
    const once = extendNotesPremium(null, 'MONTH', now);
    expect(extendNotesPremium(once, 'MONTH', now).getTime()).toBe(now.getTime() + 60 * DAY);
  });
});

describe('isNotesPremium', () => {
  it('role PREMIUM and ADMIN have it for good', () => {
    expect(isNotesPremium({ role: 'PREMIUM' }, now)).toBe(true);
    expect(isNotesPremium({ role: 'ADMIN', notesPremiumUntil: new Date(now.getTime() - DAY) }, now)).toBe(true);
  });
  it('a member has it while the paid time is ahead', () => {
    expect(isNotesPremium({ role: 'MEMBER', notesPremiumUntil: new Date(now.getTime() + DAY) }, now)).toBe(true);
    expect(isNotesPremium({ role: 'MEMBER', notesPremiumUntil: new Date(now.getTime() + DAY).toISOString() }, now)).toBe(true);
  });
  it('a member is on Free without it, once it ends, or with a bad date', () => {
    expect(isNotesPremium({ role: 'MEMBER' }, now)).toBe(false);
    expect(isNotesPremium({ role: 'MEMBER', notesPremiumUntil: null }, now)).toBe(false);
    expect(isNotesPremium({ role: 'MEMBER', notesPremiumUntil: now }, now)).toBe(false);
    expect(isNotesPremium({ role: 'MEMBER', notesPremiumUntil: 'nope' }, now)).toBe(false);
    expect(isNotesPremium(null, now)).toBe(false);
  });
});

describe('the free board rule', () => {
  it('Free sticks notes on the first board only, its first page', () => {
    expect(mayStickOn(FREE_BOARD_PATH, false)).toBe(true);
    for (const p of ['/notes/board/abc', '/notes/board/p/xyz', '/notes/lanes/abc', '/article/hello', '/', '/notes']) {
      expect(mayStickOn(p, false)).toBe(false);
    }
  });
  it('Premium sticks notes anywhere', () => {
    for (const p of [FREE_BOARD_PATH, '/notes/board/abc', '/notes/board/p/xyz', '/article/hello']) expect(mayStickOn(p, true)).toBe(true);
  });
  it('Free opens only the first board; Premium opens them all', () => {
    expect(mayOpenBoard('', false)).toBe(true);
    expect(mayOpenBoard('cm123', false)).toBe(false);
    expect(mayOpenBoard('cm123', true)).toBe(true);
  });
});
