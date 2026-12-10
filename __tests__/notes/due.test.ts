import { describe, expect, it } from 'vitest';
import { dueOf, readDue } from '@/features/notes/lib';

describe('dueOf', () => {
  const today = '2026-12-10';
  it('says how near a deadline is', () => {
    expect(dueOf('2026-12-08', today)).toEqual({ label: 'Quá hạn 2 ngày', tone: 'late', days: -2 });
    expect(dueOf('2026-12-10', today)?.label).toBe('Hạn hôm nay');
    expect(dueOf('2026-12-11', today)).toMatchObject({ label: 'Hạn ngày mai', tone: 'soon' });
    expect(dueOf('2026-12-13', today)).toMatchObject({ label: 'Còn 3 ngày', tone: 'later' });
    expect(dueOf('2026-12-24', today)?.label).toBe('Hạn 24/12');
    expect(dueOf('2027-01-05', today)?.label).toBe('Hạn 5/1/2027');
  });
  it('has nothing to say without a real day', () => {
    expect(dueOf(null, today)).toBeNull();
    expect(dueOf('2026-02-30', today)).toBeNull();
  });
});

describe('readDue', () => {
  it('keeps a real day only', () => {
    expect(readDue('2026-12-24')).toBe('2026-12-24');
    expect(readDue('24/12/2026')).toBeNull();
    expect(readDue(undefined)).toBeNull();
  });
});
