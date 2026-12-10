import { describe, expect, it } from 'vitest';
import { markPath, readDrawing, strokePath, touches } from '@/features/notes/drawing';

describe('drawing on a board', () => {
  it('keeps only strokes that can be drawn, rounded and in bounds (out to the sides of a wide board)', () => {
    const got = readDrawing([
      { c: 'red', w: 4, p: [0.123456789, 10.04, 4.5, -3, 'x', 5] },
      { c: 'yellow', w: 18, h: true, p: [0.5, 100] },
      { c: 'javascript:alert(1)', w: 4, p: [0.1, 1] },
      { c: 'red', w: 999, p: [0.1, 1] },
      { c: 'red', w: 4, p: [] },
      'junk',
    ]);
    expect(got).toEqual([
      { c: 'red', w: 4, p: [0.1235, 10, 3, 0] },
      { c: 'yellow', w: 18, h: true, p: [0.5, 100] },
    ]);
    expect(readDrawing('nope')).toEqual([]);
  });

  it('draws a path across the board width, and finds a stroke under the eraser', () => {
    const s = { c: 'ink', w: 4, p: [0, 0, 0.5, 0, 1, 0] };
    expect(strokePath(s.p, 200)).toMatch(/^M0\.0 0\.0Q100\.0 0\.0 150\.0 0\.0L200\.0 0\.0$/);
    expect(touches(s, 150, 5, 200)).toBe(true);
    expect(touches(s, 150, 40, 200)).toBe(false);
  });

  it('keeps words written on the board, and drops the ones it cannot show', () => {
    expect(readDrawing([
      { c: 'red', s: 44, x: 0.4, y: 120, t: 'Kế hoạch <b>12</b>' },
      { c: 'red', s: 44, x: 0.4, y: 120, t: '   ' },
      { c: 'yellow', s: 44, x: 0.4, y: 120, t: 'not an ink' },
      { c: 'red', s: 99, x: 0.4, y: 120, t: 'odd size' },
    ])).toEqual([{ c: 'red', s: 44, x: 0.4, y: 120, t: 'Kế hoạch <b>12</b>' }]);
  });

  it('keeps a border that can be drawn, and none that cannot', () => {
    const [a, b, c] = readDrawing([
      { c: 'ink', s: 30, x: 0.1, y: 1, t: 'a', b: 'green', bs: 'dashed' },
      { c: 'ink', s: 30, x: 0.1, y: 1, t: 'b', b: 'red', bs: 'zigzag' },
      { c: 'ink', s: 30, x: 0.1, y: 1, t: 'c', b: 'url(x)' },
    ]);
    expect(a).toMatchObject({ b: 'green', bs: 'dashed' });
    expect(b).toMatchObject({ b: 'red', bs: 'round' });
    expect(c).not.toHaveProperty('b');
  });

  it('keeps pictures from the library and images, and drops what is not one', () => {
    const got = readDrawing([
      { k: 'tree', x: 0.2, y: 50, z: 5000, c: 'green' },
      { k: 'dragon', x: 0.2, y: 50, z: 100 },
      { k: 'cloud', x: 0.2, y: 50, z: 100, c: 'url(x)' },
      { u: '/uploads/images/a.webp', x: 0.5, y: 10, z: 300, r: 0.6 },
      { u: 'javascript:alert(1)', x: 0.5, y: 10, z: 300, r: 0.6 },
      { u: '/uploads/../secret', x: 0.5, y: 10, z: 300, r: 0.6 },
      { u: 'https://x.test/a.png" onerror="x', x: 0.5, y: 10, z: 300, r: 0.6 },
    ]);
    expect(got).toEqual([
      { k: 'tree', x: 0.2, y: 50, z: 800, c: 'green' },
      { k: 'cloud', x: 0.2, y: 50, z: 100 },
      { u: '/uploads/images/a.webp', x: 0.5, y: 10, z: 300, r: 0.6 },
    ]);
  });
  it('keeps shapes: their two corners, filled only when they have an inside', () => {
    const got = readDrawing([
      { c: 'blue', w: 4, g: 'ellipse', f: true, p: [0.1, 10, 0.2, 60, 0.9, 90] },
      { c: 'red', w: 2, g: 'arrow', f: true, p: [0.1, 10, 0.3, 20] },
      { c: 'red', w: 2, g: 'star', p: [0.1, 10, 0.3, 20] },
      { c: 'ink', w: 4, g: 'rect', p: [0.1, 10] },
    ]);
    expect(got).toEqual([
      { c: 'blue', w: 4, g: 'ellipse', f: true, p: [0.1, 10, 0.2, 60] },
      { c: 'red', w: 2, g: 'arrow', p: [0.1, 10, 0.3, 20] },
      // Not a shape it knows: drawn as the line through its points.
      { c: 'red', w: 2, p: [0.1, 10, 0.3, 20] },
    ]);
  });
  it('draws a shape round its outline, and finds it there (and inside when filled)', () => {
    const rect = { c: 'ink', w: 4, g: 'rect' as const, p: [0, 0, 0.5, 100] };
    expect(markPath(rect, 200)).toBe('M0.0 0.0L100.0 0.0L100.0 100.0L0.0 100.0L0.0 0.0Z');
    expect(touches(rect, 100, 50, 200)).toBe(true);
    expect(touches(rect, 50, 50, 200)).toBe(false);
    expect(touches({ ...rect, f: true }, 50, 50, 200)).toBe(true);
    expect(markPath({ c: 'red', w: 2, g: 'arrow', p: [0, 0, 0.5, 0] }, 200)).toMatch(/^M0\.0 0\.0L100\.0 0\.0M.*L100\.0 0\.0L/);
  });
});
