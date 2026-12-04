import { describe, expect, it } from 'vitest';
import { parsePackages, platformFee, priceSummary, pruneWindowPackages, resolvePackages } from '@/features/consultations/lib/packages';
import { findBookableSlot, generateSlotDetails, generateSlotStates, parseWeeklySlots } from '@/features/consultations/lib/slots';
import { earningState, monthlyEarnings, summarizeEarnings } from '@/features/consultations/lib/earnings';

const pkg = (over: Record<string, unknown> = {}) => ({ id: 'quick', name: 'Hỏi nhanh', durationMin: 30, price: 199_000, active: true, ...over });

describe('parsePackages', () => {
  it('normalizes valid packages', () => {
    expect(parsePackages([pkg({ name: '  Hỏi   nhanh ', description: ' ngắn ' })])).toEqual({
      ok: true, packages: [{ id: 'quick', name: 'Hỏi nhanh', durationMin: 30, price: 199_000, description: 'ngắn', active: true }],
    });
    expect(parsePackages([pkg({ price: 0, active: false })])).toMatchObject({ ok: true, packages: [{ price: 0, active: false }] });
  });

  it('rejects bad names, lengths, prices and duplicates', () => {
    expect(parsePackages([pkg({ name: ' ' })]).ok).toBe(false);
    expect(parsePackages([pkg({ durationMin: 25 })]).ok).toBe(false);
    expect(parsePackages([pkg({ price: 5_000 })]).ok).toBe(false);
    expect(parsePackages([pkg({ price: 1.5 })]).ok).toBe(false);
    expect(parsePackages([pkg(), pkg()]).ok).toBe(false);
    expect(parsePackages([pkg({ id: 'Bad Id' })]).ok).toBe(false);
    expect(parsePackages(Array.from({ length: 7 }, (_, i) => pkg({ id: `p${i}` }))).ok).toBe(false);
  });
});

describe('resolvePackages', () => {
  it('derives packages from settings saved before packages existed', () => {
    const r = resolvePackages([], { durationMin: 30, price: 100_000 }, {
      weeklySlots: [{ day: 1, start: '19:00', end: '21:00' }, { day: 2, start: '09:00', end: '11:00', durationMin: 60 }],
      overrides: { '2026-10-20': [{ start: '10:00', end: '11:00', durationMin: 30 }] },
    });
    expect(r.packages.map(p => [p.id, p.name, p.durationMin, p.price])).toEqual([['d30', 'Tư vấn 30 phút', 30, 100_000], ['d60', 'Tư vấn 60 phút', 60, 100_000]]);
    expect(r.weeklySlots).toEqual([
      { day: 1, start: '19:00', end: '21:00', packageIds: ['d30'] },
      { day: 2, start: '09:00', end: '11:00', packageIds: ['d60'] },
    ]);
    expect(r.overrides['2026-10-20']).toEqual([{ start: '10:00', end: '11:00', packageIds: ['d30'] }]);
  });

  it('leaves windows open to the single derived package', () => {
    const r = resolvePackages([], { durationMin: 30, price: 0 }, { weeklySlots: [{ day: 1, start: '19:00', end: '21:00', durationMin: 30 }], overrides: {} });
    expect(r.packages.map(p => p.name)).toEqual(['Buổi tư vấn']);
    expect(r.weeklySlots).toEqual([{ day: 1, start: '19:00', end: '21:00' }]);
  });

  it('keeps stored packages as they are', () => {
    const stored = [{ id: 'a', name: 'A', durationMin: 45, price: 0, active: true }];
    expect(resolvePackages(stored, { durationMin: 30, price: 0 }, { weeklySlots: [], overrides: {} }).packages).toBe(stored);
  });
});

describe('pruneWindowPackages', () => {
  const packages = ['a', 'b', 'c'].map(id => ({ id, name: id, durationMin: 30, price: 0, active: true }));
  it('drops deleted ids and opens windows that would take none or all', () => {
    const r = pruneWindowPackages({
      weeklySlots: [
        { day: 1, start: '19:00', end: '21:00', packageIds: ['a', 'gone'] },
        { day: 2, start: '19:00', end: '21:00', packageIds: ['gone'] },
        { day: 3, start: '19:00', end: '21:00', packageIds: ['a', 'b', 'c'] },
      ],
      overrides: {},
    }, packages);
    expect(r.weeklySlots).toEqual([
      { day: 1, start: '19:00', end: '21:00', packageIds: ['a'] },
      { day: 2, start: '19:00', end: '21:00' },
      { day: 3, start: '19:00', end: '21:00' },
    ]);
  });
});

describe('package slots', () => {
  // Thursday 2026-10-08, 09:00 in Hà Nội.
  const NOW = new Date('2026-10-08T02:00:00Z');
  const base = { timezone: 'Asia/Ho_Chi_Minh', durationMin: 30, now: NOW, days: 1 };
  const window = { day: 4, start: '19:00', end: '21:00' };

  it('starts every 30 minutes while the session fits', () => {
    const slots = generateSlotDetails({ ...base, weeklySlots: [window], pkg: { id: 'mentor', durationMin: 60 } });
    expect(slots.map(s => s.start.toISOString())).toEqual(['2026-10-08T12:00:00.000Z', '2026-10-08T12:30:00.000Z', '2026-10-08T13:00:00.000Z']);
    expect(slots.every(s => s.durationMin === 60)).toBe(true);
  });

  it('uses 15-minute starts for 45-minute packages', () => {
    const slots = generateSlotDetails({ ...base, weeklySlots: [{ day: 4, start: '19:00', end: '20:00' }], pkg: { id: 'x', durationMin: 45 } });
    expect(slots.map(s => s.start.toISOString())).toEqual(['2026-10-08T12:00:00.000Z', '2026-10-08T12:15:00.000Z']);
  });

  it('only uses windows that take the package', () => {
    const weeklySlots = [{ ...window, packageIds: ['quick'] }];
    expect(generateSlotDetails({ ...base, weeklySlots, pkg: { id: 'mentor', durationMin: 60 } })).toEqual([]);
    expect(generateSlotDetails({ ...base, weeklySlots, pkg: { id: 'quick', durationMin: 30 } })).toHaveLength(4);
  });

  it('marks starts that overlap a booking of any length as taken', () => {
    const busy = [{ startAt: new Date('2026-10-08T12:30:00Z'), endAt: new Date('2026-10-08T13:00:00Z') }];
    const states = generateSlotStates({ ...base, weeklySlots: [window], pkg: { id: 'mentor', durationMin: 60 }, busy });
    expect(states.map(s => [s.start.toISOString().slice(11, 16), s.taken])).toEqual([['12:00', true], ['12:30', true], ['13:00', false]]);
    expect(findBookableSlot(new Date('2026-10-08T12:00:00Z'), { ...base, weeklySlots: [window], pkg: { id: 'mentor', durationMin: 60 }, busy })).toBeNull();
    expect(findBookableSlot(new Date('2026-10-08T13:00:00Z'), { ...base, weeklySlots: [window], pkg: { id: 'mentor', durationMin: 60 }, busy })?.durationMin).toBe(60);
  });

  it('validates window package ids', () => {
    expect(parseWeeklySlots([{ ...window, packageIds: ['quick', 'quick'] }])).toEqual({ ok: true, slots: [{ ...window, packageIds: ['quick'] }] });
    expect(parseWeeklySlots([{ ...window, packageIds: [] }])).toEqual({ ok: true, slots: [window] });
    expect(parseWeeklySlots([{ ...window, packageIds: ['Nope!'] }]).ok).toBe(false);
  });
});

describe('prices and fees', () => {
  it('summarizes package prices', () => {
    expect(priceSummary([])).toBe('');
    expect(priceSummary([{ price: 0 }])).toBe('Miễn phí');
    expect(priceSummary([{ price: 199_000 }, { price: 199_000 }])).toBe('199.000đ');
    expect(priceSummary([{ price: 299_000 }, { price: 199_000 }])).toBe('từ 199.000đ');
    expect(priceSummary([{ price: 0 }, { price: 199_000 }])).toBe('từ 0đ');
  });

  it('rounds the platform fee and never exceeds the price', () => {
    expect(platformFee(199_000, 10)).toBe(19_900);
    expect(platformFee(199_999, 15)).toBe(30_000);
    expect(platformFee(0, 10)).toBe(0);
    expect(platformFee(100_000, 0)).toBe(0);
    expect(platformFee(100_000, 150)).toBe(100_000);
  });
});

describe('earnings', () => {
  const now = new Date('2026-10-19T12:00:00Z');
  const past = new Date('2026-10-10T12:00:00Z');
  const future = new Date('2026-10-25T12:00:00Z');
  const row = (over: Record<string, unknown> = {}) => ({ price: 200_000, platformFee: 20_000, status: 'CONFIRMED', endAt: past, paidAt: past, refundedAt: null, ...over });

  it('classifies sessions', () => {
    expect(earningState(row(), now)).toBe('earned');
    expect(earningState(row({ endAt: future }), now)).toBe('upcoming');
    expect(earningState(row({ status: 'PENDING', endAt: future }), now)).toBe('upcoming');
    expect(earningState(row({ status: 'PENDING' }), now)).toBe('refund');
    expect(earningState(row({ status: 'DECLINED' }), now)).toBe('refund');
    expect(earningState(row({ paidAt: null }), now)).toBe('none');
    expect(earningState(row({ price: 0, platformFee: 0 }), now)).toBe('none');
  });

  it('sums earnings, payouts and the balance', () => {
    const rows = [row(), row({ price: 300_000, platformFee: 30_000 }), row({ endAt: future }), row({ status: 'CANCELLED' })];
    expect(summarizeEarnings(rows, [{ amount: 100_000 }], now)).toEqual({
      earned: 450_000, gross: 500_000, fees: 50_000, upcoming: 180_000, paidOut: 100_000, balance: 350_000, sessions: 2,
    });
  });

  it('groups earned sessions by month in the given zone', () => {
    const rows = [row(), row({ endAt: new Date('2026-08-31T18:00:00Z') })]; // 1 Sep 01:00 in Hà Nội
    const months = monthlyEarnings(rows, now, 'Asia/Ho_Chi_Minh', 3);
    expect(months.map(m => [m.month, m.earned, m.sessions])).toEqual([['2026-08', 0, 0], ['2026-09', 180_000, 1], ['2026-10', 180_000, 1]]);
  });
});
