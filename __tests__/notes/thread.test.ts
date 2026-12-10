import { describe, expect, it } from 'vitest';
import { DEFAULT_THREAD, readThreadStyle, threadDash, threadHex, threadPx, threadStyleToKeep } from '@/features/notes/lib';

describe('readThreadStyle', () => {
  it('is the usual thread when nothing is kept', () => {
    expect(readThreadStyle(null)).toEqual(DEFAULT_THREAD);
    expect(readThreadStyle('x')).toEqual(DEFAULT_THREAD);
  });
  it('keeps each good part, and the usual for a bad one', () => {
    const s = { kind: 'elbow', color: 'blue', line: 'dot', width: 'thick', start: 'dot', end: 'open', from: 'right-1', to: 'auto', bend: 42, points: [[0.3, -20], [0.7, 15]] as [number, number][] };
    expect(readThreadStyle(s)).toEqual(s);
    expect(readThreadStyle({ kind: 'zigzag', color: 'pink', line: 'wavy', start: 'star', from: 'middle', bend: 'far' })).toEqual(DEFAULT_THREAD);
  });
  it('reads threads kept before: dashes and arrows', () => {
    expect(readThreadStyle({ dash: true, arrow: 'end' })).toMatchObject({ line: 'dash', start: 'none', end: 'triangle' });
    expect(readThreadStyle({ arrow: 'both' })).toMatchObject({ start: 'triangle', end: 'triangle' });
  });
  it('keeps a bend within bounds, in whole pixels', () => {
    expect(readThreadStyle({ bend: 12.6 }).bend).toBe(13);
    expect(readThreadStyle({ bend: -99999 }).bend).toBe(-3000);
    expect(readThreadStyle({ bend: Infinity }).bend).toBeNull();
  });
});

describe('a thread\'s points', () => {
  it('keeps good pairs only, within bounds, at most eight', () => {
    expect(readThreadStyle({ points: [[0.5, 10], ['x', 1], [0.2], [5, 99999], [0.1234567, 3.6]] }).points).toEqual([[0.5, 10], [2, 3000], [0.1235, 4]]);
    expect(readThreadStyle({ points: Array.from({ length: 12 }, () => [0.5, 0]) }).points).toHaveLength(8);
    expect(readThreadStyle({ points: 'no' }).points).toEqual([]);
  });
  it('are kept only when there are some', () => {
    expect(threadStyleToKeep({ ...DEFAULT_THREAD, points: [] })).toBeNull();
    expect(threadStyleToKeep({ ...DEFAULT_THREAD, points: [[0.5, 4]] })).toEqual({ points: [[0.5, 4]] });
  });
});

describe('threadStyleToKeep', () => {
  it('keeps only what differs from the usual', () => {
    expect(threadStyleToKeep(DEFAULT_THREAD)).toBeNull();
    expect(threadStyleToKeep({ ...DEFAULT_THREAD, end: 'triangle', to: 'left', bend: 0 })).toEqual({ end: 'triangle', to: 'left', bend: 0 });
  });
});

describe('a thread drawn', () => {
  it('has its colour, width and dashes', () => {
    expect(threadHex(DEFAULT_THREAD)).toBe('#d6336c');
    expect(threadPx({ ...DEFAULT_THREAD, width: 'thick' })).toBe(3.8);
    expect(threadDash(DEFAULT_THREAD)).toBeUndefined();
    expect(threadDash({ ...DEFAULT_THREAD, line: 'dash' })).toMatch(/^[\d.]+ [\d.]+$/);
  });
});
