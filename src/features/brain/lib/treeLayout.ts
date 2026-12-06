/*
 * Lays out a tree top-down for drawing: each leaf gets its own column, a parent sits centred over its children,
 * each depth is a row. Pure, so it is tested without a browser.
 */

import { plainText } from './ui';

export type LayoutInput<T> = { branches: { condition: string | null; node: T }[] };

export type PlacedNode<T> = { key: string; path: number[]; depth: number; x: number; y: number; node: T };
export type PlacedEdge = { from: string; to: string; condition: string | null; x1: number; y1: number; x2: number; y2: number };

export type TreeBox = { width: number; height: number; gapX: number; gapY: number };

/** The path of branch indexes from the root, as a key: "" for the root, "0.2" for the root's 1st branch's 3rd. */
export const pathKey = (path: number[]) => path.join('.');

/** Boxes (top-left corner x, y) and edges (bottom centre of the parent → top centre of the child), plus the size of it all. */
export function layoutTree<T extends LayoutInput<T>>(root: T, box: TreeBox) {
  const nodes: PlacedNode<T>[] = [];
  const edges: PlacedEdge[] = [];
  let column = 0;
  let depthMax = 0;

  // Returns the node's centre x, in columns.
  const place = (n: T, path: number[], depth: number): number => {
    depthMax = Math.max(depthMax, depth);
    let cx: number;
    if (!n.branches.length) cx = column++;
    else {
      const xs = n.branches.map((b, i) => place(b.node, [...path, i], depth + 1));
      cx = (xs[0] + xs[xs.length - 1]) / 2;
    }
    nodes.push({ key: pathKey(path), path, depth, x: cx, y: depth, node: n });
    return cx;
  };
  place(root, [], 0);

  const stepX = box.width + box.gapX, stepY = box.height + box.gapY;
  const byKey = new Map<string, PlacedNode<T>>();
  for (const p of nodes) {
    p.x = p.x * stepX;
    p.y = p.y * stepY;
    byKey.set(p.key, p);
  }
  for (const p of nodes) {
    p.node.branches.forEach((b, i) => {
      const c = byKey.get(pathKey([...p.path, i]))!;
      edges.push({
        from: p.key, to: c.key, condition: b.condition,
        x1: p.x + box.width / 2, y1: p.y + box.height, x2: c.x + box.width / 2, y2: c.y,
      });
    });
  }
  nodes.sort((a, b) => a.depth - b.depth || a.x - b.x);
  return { nodes, edges, width: column * stepX - box.gapX, height: (depthMax + 1) * stepY - box.gapY };
}

export type OutlineInput = {
  memory: { id: string; title: string; excerpt?: string };
  branches: { condition: string | null; node: OutlineInput }[];
  cycle?: boolean;
};

export type OutlineOptions = { notes?: boolean; ids?: boolean; noteChars?: number };

/**
 * The tree as short plain text, for a prompt or a reader without the drawing: one line per branch,
 * "condition → title", with each node's first words under it.
 *
 *   Chọn tiết diện dầm theo nhịp
 *   │ Đi theo nhánh khớp với dầm đang dựng.
 *   ├─ nhịp > 9 m → Dầm nhịp > 9 m tăng lên D300x850
 *   │    Tăng chiều cao lên 850 để đủ võng.
 *   └─ nhịp ≤ 6 m → Dầm D250x500
 */
export function treeOutline(root: OutlineInput, { notes = true, ids = false, noteChars = 160 }: OutlineOptions = {}) {
  const lines: string[] = [];
  const name = (n: OutlineInput) => n.memory.title + (ids ? ` [${n.memory.id}]` : '') + (n.cycle ? ' (lặp lại, xem ở trên)' : '');
  const note = (n: OutlineInput, indent: string) => {
    if (!notes || n.cycle || !n.memory.excerpt) return;
    const text = plainText(n.memory.excerpt);
    if (!text || text === n.memory.title) return;
    lines.push(indent + (text.length > noteChars ? `${text.slice(0, noteChars - 1).trimEnd()}…` : text));
  };
  const walk = (n: OutlineInput, prefix: string) => {
    n.branches.forEach((b, i) => {
      const last = i === n.branches.length - 1;
      const below = prefix + (last ? '   ' : '│  ');
      lines.push(`${prefix}${last ? '└─' : '├─'} ${b.condition ?? '(không điều kiện)'} → ${name(b.node)}`);
      note(b.node, below + (b.node.branches.length ? '│ ' : '  '));
      walk(b.node, below);
    });
  };
  lines.push(name(root));
  note(root, root.branches.length ? '│ ' : '  ');
  walk(root, '');
  return lines.join('\n');
}
