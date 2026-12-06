/*
 * Memories as a graph that agents (and the user) can walk. Pure: no database, unit-tested.
 *
 * Memories link to each other (see RELATIONS), and also meet through what they share: a project, a tag.
 *  - trace():        why a memory exists (walk "causes" and "branch" links back) and what it led to.
 *  - decisionTree(): a decision and its branches, each with the condition to take it, down to the outcomes.
 *  - shortestPath(): the cheapest way between two memories (or a project / tag), through links, tags, projects.
 *  - recall():       answer a question: memories whose words match, then spread along links and tags, each with
 *                    the path that explains why it came up. Outdated (superseded) memories sink.
 */

export const RELATIONS = ['causes', 'supersedes', 'related', 'branch'] as const;
export type Relation = (typeof RELATIONS)[number];

/** How a link reads from either end: "A dẫn tới B", "B vì A". */
export const RELATION_LABEL: Record<Relation, { out: string; in: string }> = {
  causes: { out: 'dẫn tới', in: 'vì' },
  supersedes: { out: 'thay thế', in: 'bị thay bởi' },
  related: { out: 'liên quan', in: 'liên quan' },
  branch: { out: 'nhánh', in: 'là nhánh của' },
};

export type MemNode = { id: string; title: string; kind: string; tags: string[]; projectId: string | null; pinned: boolean; content: string };
export type MemLink = { from: string; to: string; relation: Relation; condition: string | null };

/** Lower-case without Vietnamese marks, so "dầm" matches "dam" and "Dầm". */
export function fold(s: string) {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
}

function byFrom(links: MemLink[]) {
  const m = new Map<string, MemLink[]>();
  for (const l of links) (m.get(l.from) ?? m.set(l.from, []).get(l.from)!).push(l);
  return m;
}
function byTo(links: MemLink[]) {
  const m = new Map<string, MemLink[]>();
  for (const l of links) (m.get(l.to) ?? m.set(l.to, []).get(l.to)!).push(l);
  return m;
}

/* ── Trace ───────────────────────────────────────────────────── */

export type TraceStep = { id: string; depth: number; via: Relation; condition: string | null; parent: string };

/**
 * Why `id` exists and where it led. `why` walks back along "causes" and "branch" (the decision whose branch this
 * is); `leadsTo` walks forward along "causes". `current` follows "supersedes" to the memory that replaces it now.
 * Breadth first, each memory once, `maxDepth` hops.
 */
export function trace(id: string, links: MemLink[], maxDepth = 6) {
  const out = byFrom(links), inn = byTo(links);
  const walk = (next: (n: string) => { other: string; l: MemLink }[]) => {
    const seen = new Set([id]);
    const steps: TraceStep[] = [];
    let frontier = [id];
    for (let depth = 1; depth <= maxDepth && frontier.length; depth++) {
      const nextFrontier: string[] = [];
      for (const n of frontier) {
        for (const { other, l } of next(n)) {
          if (seen.has(other)) continue;
          seen.add(other);
          steps.push({ id: other, depth, via: l.relation, condition: l.condition, parent: n });
          nextFrontier.push(other);
        }
      }
      frontier = nextFrontier;
    }
    return steps;
  };
  const why = walk(n => (inn.get(n) ?? []).filter(l => l.relation === 'causes' || l.relation === 'branch').map(l => ({ other: l.from, l })));
  const leadsTo = walk(n => (out.get(n) ?? []).filter(l => l.relation === 'causes').map(l => ({ other: l.to, l })));
  // The newest memory in the replacement chain (A supersedes B: B is replaced by A).
  let current: string | null = null;
  const seen = new Set([id]);
  for (let at = id; ;) {
    const by = (inn.get(at) ?? []).find(l => l.relation === 'supersedes' && !seen.has(l.from));
    if (!by) break;
    seen.add(by.from);
    current = at = by.from;
  }
  return { why, leadsTo, current };
}

/* ── Decision trees ──────────────────────────────────────────── */

export type TreeNode = { id: string; branches: { condition: string | null; node: TreeNode }[]; cycle?: boolean };

/** `rootId` and its "branch" links, recursively, down to `maxDepth`. A memory met again on the way is marked, not repeated. */
export function decisionTree(rootId: string, links: MemLink[], maxDepth = 8): TreeNode {
  const out = byFrom(links.filter(l => l.relation === 'branch'));
  const build = (id: string, path: Set<string>, depth: number): TreeNode => {
    if (path.has(id)) return { id, branches: [], cycle: true };
    if (depth >= maxDepth) return { id, branches: [] };
    const next = new Set(path).add(id);
    return { id, branches: (out.get(id) ?? []).map(l => ({ condition: l.condition, node: build(l.to, next, depth + 1) })) };
  };
  return build(rootId, new Set(), 0);
}

/** Whether a memory starts a decision tree: it has branches and is not itself a branch of another. */
export function treeRoots(links: MemLink[]) {
  const branchesFrom = new Set(links.filter(l => l.relation === 'branch').map(l => l.from));
  const branchTo = new Set(links.filter(l => l.relation === 'branch').map(l => l.to));
  return [...branchesFrom].filter(id => !branchTo.has(id));
}

/* ── Paths ───────────────────────────────────────────────────── */

/** Node ids in the knowledge graph: memories as they are, projects "p:<id>", tags "t:<tag>". */
export const pathNode = { project: (id: string) => `p:${id}`, tag: (t: string) => `t:${t}` };

/** What one hop of a path went through. */
export type PathVia = { type: 'link'; relation: Relation; forward: boolean; condition: string | null } | { type: 'tag'; tag: string } | { type: 'project' };
export type PathStep = { id: string; via: PathVia | null };

/** Link hops are cheapest; a shared tag costs more, a shared project most (a project touches everything in it). */
// A chain of up to four links still beats a shared project, which says little about why two memories meet.
const COST = { link: 1, tag: 2.5, project: 5 };

type Edge = { to: string; cost: number; via: PathVia };

export function buildAdjacency(nodes: MemNode[], links: MemLink[]) {
  const adj = new Map<string, Edge[]>();
  const add = (a: string, b: string, cost: number, via: PathVia) => (adj.get(a) ?? adj.set(a, []).get(a)!).push({ to: b, cost, via });
  const ids = new Set(nodes.map(n => n.id));
  for (const l of links) {
    if (!ids.has(l.from) || !ids.has(l.to)) continue;
    add(l.from, l.to, COST.link, { type: 'link', relation: l.relation, forward: true, condition: l.condition });
    add(l.to, l.from, COST.link, { type: 'link', relation: l.relation, forward: false, condition: l.condition });
  }
  // Memory → tag / project hubs and back: half the cost each way, so memory–tag–memory costs COST.tag.
  for (const n of nodes) {
    for (const t of n.tags) {
      add(n.id, pathNode.tag(t), COST.tag / 2, { type: 'tag', tag: t });
      add(pathNode.tag(t), n.id, COST.tag / 2, { type: 'tag', tag: t });
    }
    if (n.projectId) {
      add(n.id, pathNode.project(n.projectId), COST.project / 2, { type: 'project' });
      add(pathNode.project(n.projectId), n.id, COST.project / 2, { type: 'project' });
    }
  }
  return adj;
}

/** A small binary heap of [cost, id], for Dijkstra. */
class Heap {
  private a: [number, string][] = [];
  get size() { return this.a.length; }
  push(x: [number, string]) {
    const a = this.a; a.push(x);
    for (let i = a.length - 1; i > 0;) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; }
  }
  pop() {
    const a = this.a, top = a[0], last = a.pop()!;
    if (a.length) {
      a[0] = last;
      for (let i = 0; ;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]]; i = m;
      }
    }
    return top;
  }
}

/** The cheapest path from `from` to `to` (memory ids, "p:<project>" or "t:<tag>"), or null when they do not meet. */
export function shortestPath(adj: Map<string, Edge[]>, from: string, to: string, maxCost = 30): PathStep[] | null {
  if (from === to) return [{ id: from, via: null }];
  const dist = new Map([[from, 0]]);
  const prev = new Map<string, { id: string; via: PathVia }>();
  const heap = new Heap();
  heap.push([0, from]);
  while (heap.size) {
    const [d, id] = heap.pop();
    if (d > (dist.get(id) ?? Infinity)) continue;
    if (id === to) break;
    if (d > maxCost) return null;
    for (const e of adj.get(id) ?? []) {
      const nd = d + e.cost;
      if (nd < (dist.get(e.to) ?? Infinity)) { dist.set(e.to, nd); prev.set(e.to, { id, via: e.via }); heap.push([nd, e.to]); }
    }
  }
  if (!prev.has(to)) return null;
  const steps: PathStep[] = [];
  for (let at: string | undefined = to; at !== undefined;) {
    const p = prev.get(at);
    steps.push({ id: at, via: p?.via ?? null });
    at = p?.id;
  }
  return steps.reverse();
}

/* ── Recall ──────────────────────────────────────────────────── */

export type Recalled = {
  id: string;
  score: number;
  /** "match": its own words match the question; "linked": reached from a match along `path`. */
  reason: 'match' | 'linked';
  /** From the matching memory to this one (one step for a match). */
  path: PathStep[];
  /** Set when a newer memory replaces this one. */
  supersededBy: string | null;
};

const STOP = new Set(['va', 'la', 'cua', 'cho', 'the', 'nao', 'gi', 'co', 'khong', 'nhu', 'de', 'voi', 'trong', 'mot', 'cac', 'nhung', 'dung', 'nen', 'sao', 'and', 'the', 'of', 'to', 'how', 'what', 'is', 'a', 'in']);

/** The words of a question, folded, without filler words. */
export function terms(q: string) {
  return [...new Set(fold(q).split(/[^a-z0-9]+/).filter(t => t.length >= 2 && !STOP.has(t)))];
}

/** How well a memory's own words match: title and tags weigh more than the body. 0 = no match. */
export function matchScore(n: MemNode, words: string[]) {
  if (!words.length) return 0;
  const title = fold(n.title), body = fold(n.content), tags = n.tags.map(fold);
  let s = 0, hit = 0;
  for (const w of words) {
    const t = (title.includes(w) ? 3 : 0) + (tags.some(x => x === w || x.split('-').includes(w)) ? 2.5 : 0) + (body.includes(w) ? 1 : 0);
    if (t) hit++;
    s += t;
  }
  // Matching more of the question beats matching one word many ways.
  return hit ? (s / words.length) * (hit / words.length) : 0;
}

/**
 * The memories that answer `question`, best first. Only `project`'s and shared ones when a project is given.
 * Matches seed the search; their links (and shared tags) bring in what explains or follows from them, weaker with
 * each hop. A memory replaced by another sinks; the replacement is pulled in.
 */
export function recall(question: string, nodes: MemNode[], links: MemLink[], opts: { project?: string | null; limit?: number; hops?: number } = {}): Recalled[] {
  const { limit = 12, hops = 2 } = opts;
  const inScope = (n: MemNode) => opts.project == null || n.projectId === null || n.projectId === opts.project;
  const scoped = nodes.filter(inScope);
  const byId = new Map(scoped.map(n => [n.id, n]));
  const words = terms(question);
  const superseded = new Map<string, string>();
  for (const l of links) if (l.relation === 'supersedes' && byId.has(l.from) && byId.has(l.to)) superseded.set(l.to, l.from);

  const best = new Map<string, Recalled>();
  const offer = (r: Recalled) => { const cur = best.get(r.id); if (!cur || r.score > cur.score) best.set(r.id, r); };

  const seeds = scoped
    .map(n => ({ n, s: matchScore(n, words) + (n.pinned && words.length ? 0.15 : 0) }))
    .filter(x => x.s > 0.15)
    .sort((a, b) => b.s - a.s)
    .slice(0, 8);
  for (const { n, s } of seeds) offer({ id: n.id, score: s, reason: 'match', path: [{ id: n.id, via: null }], supersededBy: null });

  // Spread along links (both ways) and shared tags; each hop keeps a share of the score.
  const out = byFrom(links), inn = byTo(links);
  const tagIndex = new Map<string, string[]>();
  for (const n of scoped) for (const t of n.tags) (tagIndex.get(t) ?? tagIndex.set(t, []).get(t)!).push(n.id);
  let frontier = [...best.values()];
  for (let h = 0; h < hops; h++) {
    const next: Recalled[] = [];
    for (const r of frontier) {
      const steps: { id: string; via: PathVia; keep: number }[] = [
        ...(out.get(r.id) ?? []).map(l => ({ id: l.to, via: { type: 'link', relation: l.relation, forward: true, condition: l.condition } as PathVia, keep: l.relation === 'related' ? 0.45 : 0.6 })),
        ...(inn.get(r.id) ?? []).map(l => ({ id: l.from, via: { type: 'link', relation: l.relation, forward: false, condition: l.condition } as PathVia, keep: l.relation === 'supersedes' ? 0.9 : l.relation === 'related' ? 0.45 : 0.55 })),
        ...byId.get(r.id)!.tags.flatMap(t => (tagIndex.get(t) ?? []).filter(o => o !== r.id).map(o => ({ id: o, via: { type: 'tag', tag: t } as PathVia, keep: 0.25 }))),
      ];
      for (const st of steps) {
        if (!byId.has(st.id) || r.path.some(p => p.id === st.id)) continue;
        const cand: Recalled = { id: st.id, score: r.score * st.keep, reason: 'linked', path: [...r.path, { id: st.id, via: st.via }], supersededBy: null };
        const cur = best.get(st.id);
        if (!cur || cand.score > cur.score) { best.set(st.id, cand); next.push(cand); }
      }
    }
    frontier = next;
  }

  for (const r of best.values()) {
    const by = superseded.get(r.id);
    if (by) { r.supersededBy = by; r.score *= 0.2; }
  }
  return [...best.values()].filter(r => r.score > 0.05).sort((a, b) => b.score - a.score || a.path.length - b.path.length).slice(0, limit);
}

/* ── Searching a decision tree ───────────────────────────────── */

/** A tree as the API and the page hold it: a memory per node, branches with their conditions. */
export type SearchableTree = { memory: { id: string; title: string; excerpt?: string }; branches: { condition: string | null; node: SearchableTree }[]; cycle?: boolean };

const NUM = String.raw`(\d+(?:[.,]\d+)?)`;
const toNum = (s: string) => Number(s.replace(',', '.'));
const NEGATION = /\b(khong|ko|chua|no|not|without)\b/;
const OTHERWISE = /\b(nguoc lai|con lai|truong hop khac|khac|otherwise|else|default)\b/;

/** "nhịp 9.6 m, cao 3.6" → { nhip: 9.6, cao: 3.6 }: each number with the word before it. */
export function caseFacts(text: string) {
  const facts = new Map<string, number>();
  for (const m of fold(text).matchAll(new RegExp(String.raw`([a-z]+)\s*(?:=|:|la|bang)?\s*${NUM}`, 'g'))) facts.set(m[1], toNum(m[2]));
  return facts;
}

type Bound = { v: number; inc: boolean };
/** A numeric condition as the interval of values it accepts, about one quantity ("nhip"). */
type Test = { name: string; lo: Bound; hi: Bound; ok: (v: number) => boolean };

const inside = (lo: Bound, hi: Bound) => (v: number) => (v > lo.v || (lo.inc && v === lo.v)) && (v < hi.v || (hi.inc && v === hi.v));
const test = (name: string, lo: Bound, hi: Bound): Test => ({ name, lo, hi, ok: inside(lo, hi) });
const OPEN_LO: Bound = { v: -Infinity, inc: false }, OPEN_HI: Bound = { v: Infinity, inc: false };

/** The numeric test a condition states, if any: "nhịp > 9 m", "6 m < nhịp ≤ 9 m", "nhịp = 6". */
export function conditionTest(condition: string): Test | null {
  const c = fold(condition).replace(/>=/g, '≥').replace(/<=/g, '≤');
  const range = c.match(new RegExp(String.raw`${NUM}\s*[a-z]*\s*([<≤])\s*([a-z]+)\s*([<≤])\s*${NUM}`));
  if (range) {
    const [, lo, op1, name, op2, hi] = range;
    return test(name, { v: toNum(lo), inc: op1 === '≤' }, { v: toNum(hi), inc: op2 === '≤' });
  }
  const one = c.match(new RegExp(String.raw`([a-z]+)\s*([<≤>≥=])\s*${NUM}`));
  if (!one) return null;
  const [, name, op, n] = one;
  const v = toNum(n);
  if (op === '<' || op === '≤') return test(name, OPEN_LO, { v, inc: op === '≤' });
  if (op === '>' || op === '≥') return test(name, { v, inc: op === '≥' }, OPEN_HI);
  return test(name, { v, inc: true }, { v, inc: true });
}

/* ── Checking a tree's conditions ──────────────────────────────── */

export type IssueKind = 'overlap' | 'gap' | 'duplicate' | 'unconditioned' | 'mixed' | 'cycle';
export type BranchIssue = { kind: IssueKind; message: string };
export type TreeIssue = BranchIssue & { path: number[]; at: string };

// The larger of two lower bounds (an open one is later at the same value), the smaller of two upper bounds.
const maxLo = (a: Bound, b: Bound) => (a.v > b.v || (a.v === b.v && !a.inc) ? a : b);
const minHi = (a: Bound, b: Bound) => (a.v < b.v || (a.v === b.v && !a.inc) ? a : b);
const nonEmpty = (lo: Bound, hi: Bound) => lo.v < hi.v || (lo.v === hi.v && lo.inc && hi.inc);

/** The interval in words, as the conditions write it: "nhịp ≤ 6 m", "6 m < nhịp ≤ 9 m", "nhịp = 9 m". Values from 0 count as unbounded below. */
function describe(lo: Bound, hi: Bound, name: string, unit: string) {
  const u = (v: number) => `${v}${unit ? ` ${unit}` : ''}`;
  if (lo.v === hi.v) return `${name} = ${u(lo.v)}`;
  const fromStart = lo.v === -Infinity || (lo.v <= 0 && lo.inc);
  if (fromStart && hi.v === Infinity) return `mọi ${name}`;
  if (fromStart) return `${name} ${hi.inc ? '≤' : '<'} ${u(hi.v)}`;
  if (hi.v === Infinity) return `${name} ${lo.inc ? '≥' : '>'} ${u(lo.v)}`;
  return `${u(lo.v)} ${lo.inc ? '≤' : '<'} ${name} ${hi.inc ? '≤' : '<'} ${u(hi.v)}`;
}

/** The values from 0 up that no interval takes. */
function gaps(tests: Test[]) {
  const out: [Bound, Bound][] = [];
  let cur: Bound = { v: 0, inc: true };
  const sorted = [...tests].sort((a, b) => a.lo.v - b.lo.v || Number(b.lo.inc) - Number(a.lo.inc));
  for (const t of sorted) {
    if (cur.v === Infinity) break;
    const covers = t.lo.v < cur.v || (t.lo.v === cur.v && (t.lo.inc || !cur.inc));
    if (!covers) {
      const hi = { v: t.lo.v, inc: !t.lo.inc };
      if (nonEmpty(cur, hi)) out.push([cur, hi]);
    }
    const next = { v: t.hi.v, inc: !t.hi.inc };
    if (next.v > cur.v || (next.v === cur.v && !next.inc)) cur = next;
  }
  if (cur.v < Infinity) out.push([cur, OPEN_HI]);
  return out;
}

/**
 * What can go wrong choosing among one node's branches: two branches true for the same case (overlap), cases no
 * branch takes (gap, checked when all conditions are numeric about one quantity and none says "ngược lại"),
 * the same condition twice, branches without a condition, or conditions about different quantities.
 */
export function checkBranches(conditions: (string | null)[]): BranchIssue[] {
  if (conditions.length < 2) return [];
  const issues: BranchIssue[] = [];
  const bare = conditions.filter(c => !c?.trim()).length;
  if (bare) issues.push({ kind: 'unconditioned', message: `${bare} nhánh không ghi điều kiện: không biết khi nào đi nhánh đó.` });
  const seen = new Map<string, string>();
  for (const c of conditions) {
    if (!c?.trim()) continue;
    const k = fold(c).replace(/\s+/g, ' ').trim();
    if (seen.has(k)) issues.push({ kind: 'duplicate', message: `Hai nhánh cùng điều kiện “${c}”.` });
    else seen.set(k, c);
  }
  const written = conditions.filter((c): c is string => !!c?.trim());
  const otherwise = written.some(c => OTHERWISE.test(fold(c)));
  const numeric = written.map(c => ({ c, t: conditionTest(c) })).filter((x): x is { c: string; t: Test } => !!x.t);
  const names = [...new Set(numeric.map(x => x.t.name))];
  // The quantity's name and unit as written ("nhịp", "m"), not folded.
  const label = (name: string) => {
    for (const { c } of numeric) {
      const w = c.split(/[^\p{L}]+/u).find(t => fold(t) === name);
      if (w) return w;
    }
    return name;
  };
  const unitOf = (name: string) => {
    for (const { c, t } of numeric) {
      const m = t.name === name && c.match(/\d(?:[.,]\d+)?\s*([A-Za-zµ]+)(?!\p{L})/u);
      if (m && fold(m[1]) !== name) return m[1];
    }
    return '';
  };
  if (names.length > 1) {
    issues.push({ kind: 'mixed', message: `Các nhánh xét nhiều đại lượng (${names.map(label).join(', ')}): một trường hợp có thể khớp nhiều nhánh. Nên tách thành từng tầng, mỗi tầng một đại lượng.` });
  }
  for (const name of names) {
    const group = numeric.filter(x => x.t.name === name);
    const [n, unit] = [label(name), unitOf(name)];
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const lo = maxLo(group[i].t.lo, group[j].t.lo), hi = minHi(group[i].t.hi, group[j].t.hi);
        if (nonEmpty(lo, hi) && fold(group[i].c) !== fold(group[j].c)) {
          issues.push({ kind: 'overlap', message: `“${group[i].c}” và “${group[j].c}” cùng đúng khi ${describe(lo, hi, n, unit)}.` });
        }
      }
    }
    if (!otherwise && names.length === 1 && numeric.length === written.length && !bare) {
      for (const [lo, hi] of gaps(group.map(x => x.t))) issues.push({ kind: 'gap', message: `Chưa có nhánh cho ${describe(lo, hi, n, unit)}.` });
    }
  }
  return issues;
}

/** Every node's branch issues, and loops, with the path to the node and its title. */
export function checkTree(root: SearchableTree): TreeIssue[] {
  const out: TreeIssue[] = [];
  const visit = (n: SearchableTree, path: number[]) => {
    for (const i of checkBranches(n.branches.map(b => b.condition))) out.push({ ...i, path, at: n.memory.title });
    n.branches.forEach((b, i) => {
      if (b.node.cycle) out.push({ kind: 'cycle', message: `Nhánh “${b.condition ?? '…'}” quay lại “${b.node.memory.title}”: cây bị vòng.`, path, at: n.memory.title });
      else visit(b.node, [...path, i]);
    });
  };
  visit(root, []);
  return out;
}

export type WalkStep = { branch: number; condition: string | null; by: 'number' | 'words' | 'otherwise' };
export type TreeWalkResult = {
  /** Branch indexes from the root, with why each was taken. */
  steps: WalkStep[];
  /** true: reached a conclusion (a node without branches). false: stopped where nothing in the case decides. */
  done: boolean;
  /** Where it stopped undecided: the conditions to choose from there. */
  options: string[];
};

/**
 * Walk a decision tree for a case described in words ("nhịp 9.6 m, có tải tập trung"). At each node:
 * a numeric condition about a value the case gives is checked (9.6 > 9); otherwise the condition whose words the
 * case contains best (at least half of them); a negative or "ngược lại" branch is taken when no other one matched.
 * Stops at a conclusion, a loop, or where the case says nothing that decides.
 */
export function walkTree(root: SearchableTree, caseText: string): TreeWalkResult {
  const facts = caseFacts(caseText);
  const words = new Set(terms(caseText));
  const caseNegates = NEGATION.test(fold(caseText));
  const steps: WalkStep[] = [];
  for (let at = root; ;) {
    if (!at.branches.length || at.cycle) return { steps, done: !at.cycle, options: [] };
    let pick: WalkStep | null = null;
    // 1. Numbers.
    at.branches.forEach((b, i) => {
      const t = b.condition ? conditionTest(b.condition) : null;
      const v = t ? facts.get(t.name) : undefined;
      if (!pick && t && v !== undefined && t.ok(v)) pick = { branch: i, condition: b.condition, by: 'number' };
    });
    // 2. Words: the best share of a positive condition's words found in the case (negative ones only if the case negates).
    if (!pick) {
      let best = 0.5 - 1e-9;
      at.branches.forEach((b, i) => {
        if (!b.condition || conditionTest(b.condition)) return;
        const f = fold(b.condition);
        if (OTHERWISE.test(f) || (NEGATION.test(f) && !caseNegates)) return;
        const want = terms(b.condition).filter(w => !NEGATION.test(w));
        if (!want.length) return;
        const share = want.filter(w => words.has(w)).length / want.length;
        if (share > best) { best = share; pick = { branch: i, condition: b.condition, by: 'words' }; }
      });
    }
    // 3. The fallback branch, when nothing else matched and the case says something about this choice.
    if (!pick) {
      const others = at.branches.map((b, i) => ({ b, i })).filter(({ b }) => b.condition && (OTHERWISE.test(fold(b.condition)) || NEGATION.test(fold(b.condition))));
      const sayable = at.branches.some(b => b.condition && terms(b.condition).some(w => words.has(w) && !NEGATION.test(w)))
        || at.branches.some(b => { const t = b.condition ? conditionTest(b.condition) : null; return !!t && facts.has(t.name); });
      if (others.length === 1 && sayable) pick = { branch: others[0].i, condition: others[0].b.condition, by: 'otherwise' };
    }
    if (!pick) return { steps, done: false, options: at.branches.map(b => b.condition ?? b.node.memory.title) };
    steps.push(pick);
    at = at.branches[(pick as WalkStep).branch].node;
  }
}

/**
 * Nodes of the tree whose title, text or incoming condition contain the words of `q`, with their branch path from
 * the root, best first. Weak matches (under 60% of the best one, e.g. one word of two) are left out.
 */
export function findInTree(root: SearchableTree, q: string) {
  const words = terms(q);
  if (!words.length) return [];
  const out: { path: number[]; id: string; score: number }[] = [];
  const visit = (n: SearchableTree, path: number[], incoming: string | null) => {
    const s = matchScore({ id: n.memory.id, title: n.memory.title, content: `${n.memory.excerpt ?? ''} ${incoming ?? ''}`, tags: [], kind: '', projectId: null, pinned: false }, words);
    if (s > 0.15) out.push({ path, id: n.memory.id, score: s });
    if (!n.cycle) n.branches.forEach((b, i) => visit(b.node, [...path, i], b.condition));
  };
  visit(root, [], null);
  const top = Math.max(0, ...out.map(o => o.score));
  return out.filter(o => o.score >= top * 0.6).sort((a, b) => b.score - a.score);
}

/* ── Near duplicates ─────────────────────────────────────────── */

/**
 * How alike two titles are, 0..1 (Dice: shared words over both titles' words; folded, without filler words).
 * Counting both titles keeps two generic words in common ("quy ước") from making "Quy ước commit" look like
 * "Quy ước đặt tên dầm". Titles of one word count only when equal.
 */
export function titleSimilarity(a: string, b: string) {
  const A = new Set(terms(a)), B = new Set(terms(b));
  if (!A.size || !B.size) return 0;
  const shared = [...A].filter(w => B.has(w)).length;
  if (Math.min(A.size, B.size) === 1) return fold(a).trim() === fold(b).trim() ? 1 : 0;
  return (2 * shared) / (A.size + B.size);
}

/** The memories among `candidates` that look like the same topic as `title`, most alike first. */
export function similarMemories<T extends { id: string; title: string }>(title: string, candidates: T[], opts: { exclude?: string; min?: number; limit?: number } = {}) {
  const { min = 0.6, limit = 3 } = opts;
  return candidates
    .filter(c => c.id !== opts.exclude)
    .map(c => ({ item: c, score: titleSimilarity(title, c.title) }))
    .filter(x => x.score >= min)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
