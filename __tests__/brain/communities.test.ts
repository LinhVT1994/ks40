import { describe, expect, it } from 'vitest';
import { communities } from '@/features/admin/lib/communities';

/** Edges (a, b, kind) of a clique over `nodes`. */
const clique = (nodes: number[]) => nodes.flatMap((a, i) => nodes.slice(i + 1).flatMap(b => [a, b, 0]));

describe('communities', () => {
  it('finds two dense groups joined by one link', () => {
    const edges = [...clique([0, 1, 2, 3, 4]), ...clique([5, 6, 7, 8, 9]), 4, 5, 0];
    const { group, count } = communities(10, edges);
    expect(count).toBe(2);
    expect(new Set([0, 1, 2, 3, 4].map(i => group[i])).size).toBe(1);
    expect(new Set([5, 6, 7, 8, 9].map(i => group[i])).size).toBe(1);
    expect(group[0]).not.toBe(group[9]);
  });

  it('does not let a hub everyone links to merge every group', () => {
    const edges = [...clique([0, 1, 2, 3]), ...clique([4, 5, 6, 7])];
    for (let i = 0; i < 8; i++) edges.push(i, 8, 2);
    const { group } = communities(9, edges, { hubLimit: 5 });
    expect(group[0]).not.toBe(group[4]);
  });

  it('numbers groups by size and leaves lone nodes on their own', () => {
    const edges = [...clique([0, 1, 2]), ...clique([3, 4, 5, 6])];
    const { group, sizes } = communities(8, edges);
    expect(group[3]).toBe(0);
    expect(group[0]).toBe(1);
    expect(sizes).toEqual([4, 3, 1]);
  });

  it('is the same every run', () => {
    const edges = [...clique([0, 1, 2, 3]), 3, 4, 0, ...clique([4, 5, 6])];
    expect([...communities(7, edges).group]).toEqual([...communities(7, edges).group]);
  });
});
