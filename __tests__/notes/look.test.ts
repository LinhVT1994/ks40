import { describe, expect, it } from 'vitest';
import { DEFAULT_LOOK, lookTilt, lookToKeep, readLook, tiltOf } from '@/features/notes/lib';

describe("a sheet's look", () => {
  it('is the usual one when nothing, or nothing sensible, is kept', () => {
    expect(readLook(null)).toEqual(DEFAULT_LOOK);
    expect(readLook([1, 2])).toEqual(DEFAULT_LOOK);
    expect(readLook({ attach: 'glue', tilt: 9, fold: 'yes', lines: 'zigzag' })).toEqual(DEFAULT_LOOK);
  });

  it('keeps each part it is given, the rest as usual', () => {
    expect(readLook({ attach: 'pin', at: 'left', lines: 'grid' })).toEqual({ ...DEFAULT_LOOK, attach: 'pin', at: 'left', lines: 'grid' });
    expect(readLook({ fold: false, shadow: 'deep', tilt: 'none' })).toEqual({ ...DEFAULT_LOOK, fold: false, shadow: 'deep', tilt: 'none' });
  });

  it('holds two corners with tape only', () => {
    expect(readLook({ attach: 'tape', at: 'corners' }).at).toBe('corners');
    expect(readLook({ attach: 'clip', at: 'corners' }).at).toBe('center');
    expect(readLook({ attach: 'tape', at: 'tl' }).at).toBe('tl');
    expect(readLook({ attach: 'pin', at: 'tr' }).at).toBe('center');
  });

  it('is kept as what differs from the usual, or not at all', () => {
    expect(lookToKeep(DEFAULT_LOOK)).toBeNull();
    expect(lookToKeep({ ...DEFAULT_LOOK, attach: 'clip', fold: false })).toEqual({ attach: 'clip', fold: false });
  });

  it('leans as asked', () => {
    const id = 'note-123';
    expect(lookTilt({ ...DEFAULT_LOOK, tilt: 'none' }, id)).toBe(0);
    expect(lookTilt(DEFAULT_LOOK, id)).toBe(tiltOf(id));
    const more = lookTilt({ ...DEFAULT_LOOK, tilt: 'more' }, id);
    expect(Math.abs(more)).toBeGreaterThan(Math.abs(tiltOf(id)));
    expect(Math.sign(more)).toBe(Math.sign(tiltOf(id)) || 1);
  });
});
