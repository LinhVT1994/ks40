import { describe, expect, it } from 'vitest';
import { parseDesign, designText, type ConnectorElement, type DesignElement } from '@/features/books/design/types';
import { connectorPath } from '@/features/books/design/connector';

const box = (id: string, x: number, y: number, w = 100, h = 60, shape: 'rect' | 'circle' | 'diamond' = 'rect'): DesignElement =>
  ({ id, type: 'shape', shape, x, y, w, h, text: id });
const link = (from: string, to: string, extra: Partial<ConnectorElement> = {}): ConnectorElement =>
  ({ id: `${from}-${to}`, type: 'connector', x: 0, y: 0, w: 1, h: 1, from: { id: from, x: 0, y: 0 }, to: { id: to, x: 0, y: 0 }, ...extra });

describe('connectorPath', () => {
  it('meets the edges of the boxes it joins, not their centres', () => {
    const els = [box('a', 0, 0), box('b', 300, 0)];
    const p = connectorPath(link('a', 'b'), els);
    expect(p.start).toEqual({ x: 100, y: 30 });
    expect(p.end).toEqual({ x: 300, y: 30 });
    expect(p.inDir).toEqual({ x: 1, y: 0 });
  });

  it('follows a box that moved', () => {
    const c = link('a', 'b');
    const before = connectorPath(c, [box('a', 0, 0), box('b', 0, 300)]);
    const after = connectorPath(c, [box('a', 0, 0), box('b', 200, 300)]);
    expect(after.end).not.toEqual(before.end);
  });

  it('meets a circle on its rim and a diamond on its slope', () => {
    const circle = connectorPath(link('a', 'b'), [box('a', 0, 0, 100, 100, 'circle'), box('b', 400, 400)]);
    expect(Math.hypot(circle.start.x - 50, circle.start.y - 50)).toBeCloseTo(50, 5);
    const diamond = connectorPath(link('a', 'b'), [box('a', 0, 0, 100, 100, 'diamond'), box('b', 400, 400)]);
    expect(Math.abs(diamond.start.x - 50) / 50 + Math.abs(diamond.start.y - 50) / 50).toBeCloseTo(1, 5);
  });

  it('bends once, going up first, when an elbow climbs back to a box apart both ways', () => {
    const p = connectorPath(link('b', 'a', { route: 'elbow' }), [box('a', 0, 0), box('b', 300, 300)]);
    expect(p.d).toMatch(/^M[\d.,]+ V[\d.]+ H[\d.]+$/);
    expect(p.start).toEqual({ x: 350, y: 300 });
    expect(p.end).toEqual({ x: 100, y: 30 });
  });

  it('draws to a free point when an end is on nothing (or on a box that is gone)', () => {
    const p = connectorPath(link('a', 'gone'), [box('a', 0, 0)]);
    expect(p.end).toEqual({ x: 0, y: 0 });
  });
});

describe('parseDesign with diagrams', () => {
  it('keeps diamonds, words in shapes and connectors, and drops what is not one', () => {
    const d = parseDesign({ pages: [{ elements: [
      { id: 'a', type: 'shape', shape: 'diamond', x: 0, y: 0, w: 100, h: 80, text: 'Đúng không?', textColor: '#123456' },
      { id: 'l', type: 'connector', from: { id: 'a', x: 0, y: 0 }, to: { x: 10, y: 20 }, route: 'curve', endHead: 'dot', label: 'Có', stroke: 'url(javascript:1)' },
      { id: 'bad', type: 'connector', from: { id: 'a' } },
    ] }] });
    const els = d!.pages[0].elements;
    expect(els).toHaveLength(2);
    expect(els[0]).toMatchObject({ shape: 'diamond', text: 'Đúng không?', textColor: '#123456' });
    expect(els[1]).toMatchObject({ type: 'connector', route: 'curve', endHead: 'dot', label: 'Có', to: { x: 10, y: 20 } });
    expect((els[1] as ConnectorElement).stroke).toBeUndefined();
    expect(designText(d!)).toContain('Đúng không?');
  });
});
