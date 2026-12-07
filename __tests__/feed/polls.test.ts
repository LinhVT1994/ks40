import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
vi.mock('@/lib/db', () => ({ db: {} }));
import { POLL_LIMITS, cleanPoll, pollCreate } from '@/features/community/server/polls';

describe('polls: what a poll may be', () => {
  it('is no poll when none is given', () => {
    expect(cleanPoll(null)).toBeNull();
    expect(cleanPoll(undefined)).toBeNull();
  });

  it('trims options, drops empty ones and repeats (case ignored)', () => {
    const p = cleanPoll({ options: ['  ChatGPT ', 'Claude', '', 'chatgpt', 'Gemini   Pro'] });
    expect(p).toMatchObject({ options: ['ChatGPT', 'Claude', 'Gemini Pro'], multiple: false, allowAi: false, closesAt: null });
  });

  it('needs at least two different options, at most the limit', () => {
    expect(cleanPoll({ options: ['A', 'a', ' '] })).toMatch(/ít nhất 2/);
    const many = Array.from({ length: POLL_LIMITS.maxOptions + 1 }, (_, i) => `Phương án ${i}`);
    expect(cleanPoll({ options: many })).toMatch(/tối đa 10/);
  });

  it('refuses an option that is too long', () => {
    expect(cleanPoll({ options: ['x'.repeat(POLL_LIMITS.option + 1), 'B'] })).toMatch(/tối đa 80 ký tự/);
  });

  it('keeps the settings and turns days into a closing time', () => {
    const before = Date.now();
    const p = cleanPoll({ options: ['A', 'B'], multiple: true, allowAi: true, days: 3 });
    if (!p || typeof p === 'string') throw new Error('expected a poll');
    expect(p.multiple).toBe(true);
    expect(p.allowAi).toBe(true);
    expect(p.closesAt!.getTime()).toBeGreaterThanOrEqual(before + 3 * 86400_000);
  });

  it('refuses a duration outside 1–30 days', () => {
    expect(cleanPoll({ options: ['A', 'B'], days: 0 })).toMatch(/Thời hạn/);
    expect(cleanPoll({ options: ['A', 'B'], days: 31 })).toMatch(/Thời hạn/);
    expect(cleanPoll({ options: ['A', 'B'], days: Number.NaN })).toMatch(/Thời hạn/);
  });

  it('creates the options in the order written', () => {
    const p = cleanPoll({ options: ['A', 'B', 'C'] });
    if (!p || typeof p === 'string') throw new Error('expected a poll');
    expect(pollCreate(p).options).toEqual({ create: [{ label: 'A', order: 0 }, { label: 'B', order: 1 }, { label: 'C', order: 2 }] });
  });
});
