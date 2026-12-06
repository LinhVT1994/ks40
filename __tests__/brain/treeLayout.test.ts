import { describe, expect, it } from 'vitest';
import { layoutTree, treeOutline } from '@/features/brain/lib/treeLayout';

type T = { id: string; branches: { condition: string | null; node: T }[] };
const n = (id: string, ...kids: [string | null, T][]): T => ({ id, branches: kids.map(([condition, node]) => ({ condition, node })) });
const box = { width: 100, height: 40, gapX: 20, gapY: 60 };

describe('layoutTree', () => {
  it('gives each leaf a column, centres parents and stacks depths', () => {
    const t = n('q', ['big', n('b', ['load', n('c')], ['no load', n('d')])], ['small', n('s')]);
    const l = layoutTree(t, box);
    const at = (id: string) => l.nodes.find(p => p.node.id === id)!;
    expect([at('c').x, at('d').x, at('s').x]).toEqual([0, 120, 240]);
    expect(at('b').x).toBe(60);
    expect(at('q').x).toBe(150);
    expect([at('q').y, at('b').y, at('c').y]).toEqual([0, 100, 200]);
    expect(l.width).toBe(340);
    expect(l.height).toBe(240);
    expect(at('d').key).toBe('0.1');
  });

  it('runs edges from the parent bottom to the child top, with the condition', () => {
    const l = layoutTree(n('q', ['yes', n('a')], ['no', n('b')]), box);
    expect(l.edges).toEqual([
      { from: '', to: '0', condition: 'yes', x1: 110, y1: 40, x2: 50, y2: 100 },
      { from: '', to: '1', condition: 'no', x1: 110, y1: 40, x2: 170, y2: 100 },
    ]);
  });

  it('lays out a lone node', () => {
    expect(layoutTree(n('x'), box)).toMatchObject({ width: 100, height: 40, nodes: [{ key: '', x: 0, y: 0 }] });
  });
});

type O = { memory: { id: string; title: string; excerpt?: string }; branches: { condition: string | null; node: O }[]; cycle?: boolean };
const o = (title: string, excerpt: string, ...kids: [string | null, O][]): O =>
  ({ memory: { id: title.toLowerCase().replace(/\W+/g, '-'), title, excerpt }, branches: kids.map(([condition, node]) => ({ condition, node })) });

describe('treeOutline', () => {
  const tree = o('Chọn dầm', 'Theo **nhịp** L.',
    ['L > 9 m', o('D300x850', 'Đủ võng.')],
    ['6 m < L ≤ 9 m', o('Có dầm phụ?', '', ['có', o('D300x700', 'Thêm đai.')], [null, o('D250x600', '')])],
    ['L ≤ 6 m', o('D250x500', 'D250x500')]);

  it('draws one line per branch, with notes under the nodes', () => {
    expect(treeOutline(tree)).toBe([
      'Chọn dầm',
      '│ Theo nhịp L.',
      '├─ L > 9 m → D300x850',
      '│    Đủ võng.',
      '├─ 6 m < L ≤ 9 m → Có dầm phụ?',
      '│  ├─ có → D300x700',
      '│  │    Thêm đai.',
      '│  └─ (không điều kiện) → D250x600',
      '└─ L ≤ 6 m → D250x500',
    ].join('\n'));
  });

  it('leaves notes out, adds ids, cuts long notes and marks a repeated node', () => {
    expect(treeOutline(tree, { notes: false }).split('\n')).toHaveLength(6); // the root and 5 branches
    expect(treeOutline(o('A', ''), { ids: true })).toBe('A [a]');
    expect(treeOutline(o('A', 'x'.repeat(50)), { noteChars: 10 })).toBe(`A\n  ${'x'.repeat(9)}…`);
    expect(treeOutline({ ...o('A', ''), branches: [{ condition: 'c', node: { ...o('A', 'note'), cycle: true } }] }))
      .toBe('A\n└─ c → A (lặp lại, xem ở trên)');
  });
});
