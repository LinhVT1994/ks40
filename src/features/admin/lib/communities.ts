/*
 * Groups of nodes that are linked more among themselves than to the rest ("communities"), for colouring the
 * brain atlas by group. Weighted label propagation: every node starts in its own group and repeatedly joins the
 * group most of its links point to, until nothing changes. Linear in the number of links per round, a few rounds.
 *
 * Very common hubs (a record kind every project uses) would glue everything into one group, so links to a node
 * with more than `hubLimit` links are left out of the vote; they still pull nodes together in the layout.
 */

export function communities(n: number, edges: ArrayLike<number>, opts: { stride?: number; weight?: (kind: number) => number; hubLimit?: number; rounds?: number } = {}) {
  const stride = opts.stride ?? 3;
  const weight = opts.weight ?? (() => 1);
  const deg = new Int32Array(n);
  for (let e = 0; e < edges.length; e += stride) { deg[edges[e]]++; deg[edges[e + 1]]++; }
  const hubLimit = opts.hubLimit ?? Math.max(30, Math.round(Math.sqrt(n) * 3));

  // Adjacency in CSR form: offsets, neighbours, weights.
  const off = new Int32Array(n + 1);
  const keep = (a: number, b: number) => deg[a] <= hubLimit && deg[b] <= hubLimit;
  for (let e = 0; e < edges.length; e += stride) {
    const a = edges[e], b = edges[e + 1];
    if (a !== b && keep(a, b)) { off[a + 1]++; off[b + 1]++; }
  }
  for (let i = 0; i < n; i++) off[i + 1] += off[i];
  const nb = new Int32Array(off[n]), w = new Float32Array(off[n]), fill = off.slice(0, n);
  for (let e = 0; e < edges.length; e += stride) {
    const a = edges[e], b = edges[e + 1];
    if (a === b || !keep(a, b)) continue;
    const k = stride > 2 ? weight(edges[e + 2]) : 1;
    nb[fill[a]] = b; w[fill[a]++] = k;
    nb[fill[b]] = a; w[fill[b]++] = k;
  }

  const label = new Int32Array(n);
  for (let i = 0; i < n; i++) label[i] = i;
  // A fixed, well-mixed visiting order, so the result is the same every time.
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => ((a * 2654435761) >>> 0) - ((b * 2654435761) >>> 0));
  const score = new Map<number, number>();
  for (let round = 0; round < (opts.rounds ?? 25); round++) {
    let changed = 0;
    for (const i of order) {
      if (off[i] === off[i + 1]) continue;
      score.clear();
      for (let k = off[i]; k < off[i + 1]; k++) score.set(label[nb[k]], (score.get(label[nb[k]]) ?? 0) + w[k]);
      let best = label[i], bestScore = score.get(best) ?? 0;
      for (const [l, s] of score) if (s > bestScore || (s === bestScore && l < best)) { best = l; bestScore = s; }
      if (best !== label[i]) { label[i] = best; changed++; }
    }
    if (!changed) break;
  }

  // Number the groups by size, largest first.
  const size = new Map<number, number>();
  for (let i = 0; i < n; i++) size.set(label[i], (size.get(label[i]) ?? 0) + 1);
  const rank = new Map([...size].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([l], k) => [l, k]));
  const group = new Int32Array(n);
  for (let i = 0; i < n; i++) group[i] = rank.get(label[i])!;
  return { group, count: rank.size, sizes: [...size.values()].sort((a, b) => b - a) };
}
