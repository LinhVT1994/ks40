import { describe, expect, it } from 'vitest';
import { SAMPLE_FRAME, SAMPLE_HEIGHT, SAMPLE_THREADS, sampleDrop, sampleDrawing, sampleNotes } from '@/features/notes/sampleBoard';
import { boardLeft, boardX } from '@/features/notes/drawing';

const SAMPLE_NOTES = sampleNotes();
const MEMBER_SAMPLE_NOTES = sampleNotes();
const SAMPLE_DRAWING = sampleDrawing();
import { readDrawing } from '@/features/notes/drawing';
import { DEFAULT_THREAD, PAGE_NOTE_LIMITS, readLook, readThreadStyle } from '@/features/notes/lib';
import { cleanRich } from '@/features/notes/rich';

describe('the sample board', () => {
  for (const [who, notes] of [['guest', SAMPLE_NOTES], ['member', MEMBER_SAMPLE_NOTES]] as const) {
    it(`ties every thread to a note of the ${who}'s board`, () => {
      const keys = new Set(notes.map(n => n.key));
      expect(keys.size).toBe(notes.length);
      for (const t of SAMPLE_THREADS) {
        expect(keys.has(t.from)).toBe(true);
        expect(keys.has(t.to)).toBe(true);
      }
    });
    it(`keeps the ${who}'s notes as a note may be: its text, its look, its place`, () => {
      for (const n of notes) {
        expect(n.content.length).toBeLessThanOrEqual(PAGE_NOTE_LIMITS.content);
        // Only the formatting a note may hold: cleaned, it is the same.
        expect(cleanRich(n.content)).toBe(n.content);
        const look = readLook(n.look);
        for (const [k, v] of Object.entries(n.look)) expect(look[k as keyof typeof look]).toBe(v);
        expect(n.x).toBeGreaterThanOrEqual(0);
        expect(n.x).toBeLessThan(1);
      }
    });
  }
  it('gives each thread a look of its own, all of it kept', () => {
    for (const t of SAMPLE_THREADS) {
      const st = readThreadStyle(t.style);
      for (const [k, v] of Object.entries(t.style)) expect(st[k as keyof typeof st]).toEqual(v);
      expect(st).not.toEqual(DEFAULT_THREAD);
    }
  });
  it('is the same for someone anonymous as for a member', () => {
    expect(MEMBER_SAMPLE_NOTES.map(n => n.content)).toEqual(SAMPLE_NOTES.map(n => n.content));
  });
  it('draws only what the board can draw: words, pictures from the library, strokes, every one of them kept', () => {
    expect(readDrawing(SAMPLE_DRAWING)).toHaveLength(SAMPLE_DRAWING.length);
    // No images: someone anonymous can't keep one.
    expect(SAMPLE_DRAWING.some(m => 'u' in m)).toBe(false);
  });
  it('sits in the middle of the board, however wide, and its drawing with it', () => {
    for (const w of [1016, 1400, 1920, 3440]) {
      const xs = sampleNotes().map(n => boardLeft(n.x, w));
      const left = Math.min(...xs), right = Math.max(...sampleNotes().map(n => boardLeft(n.x, w) + n.width));
      // As much room on either side, give or take a few pixels.
      expect(Math.abs(left - (w - right))).toBeLessThan(30);
      expect(right - left).toBeLessThanOrEqual(SAMPLE_FRAME);
    }
    // The first note, and the word pointing at it, are as far apart on any screen.
    const hello = sampleNotes()[0].x, word = SAMPLE_DRAWING.find(m => 't' in m && m.t.includes('bắt đầu')) as { x: number };
    expect(boardLeft(hello, 3440) - boardLeft(word.x, 3440)).toBeCloseTo(boardLeft(hello, 1200) - boardLeft(word.x, 1200), 3);
  });
  it('turns a place on the board into an x and back', () => {
    for (const w of [800, 1200, 2560]) expect(boardLeft(boardX(345, w), w)).toBeCloseTo(345, 6);
  });
  it('fits in its height, and is put in the middle of the board up and down', () => {
    const ys = sampleDrawing(0).flatMap(m => ('p' in m ? m.p.filter((_, i) => i % 2) : [m.y]));
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...ys)).toBeLessThanOrEqual(SAMPLE_HEIGHT);
    expect(sampleDrop(1000)).toBe(153);
    // Never under the top, nor far down an unusually tall window.
    expect(sampleDrop(600)).toBe(16);
    expect(sampleDrop(800)).toBe(53);
    expect(sampleDrop(3000)).toBe(288);
  });
});
