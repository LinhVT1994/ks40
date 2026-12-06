/*
 * The admin's brain atlas: every user's Brain as one map, users → projects → sessions and memories,
 * plus the hubs that tie them across users: memory tags, record kinds and log sources. Pure: takes rows already read from the DB.
 *
 * Built for size (tens of thousands of nodes):
 *  - The layout is computed here in O(n), no force simulation: each node's children are packed around it on a
 *    golden-angle spiral whose radius grows with the area already used ("sunflower" packing), biggest first.
 *    Leaves pack around their project, projects (and the user's shared memories) around their user, users around
 *    the centre. The map is readable on the first frame; a force layout can still refine it in the browser.
 *  - The output is columnar (one array per attribute, edges as a flat list of indexes), small to send and quick to load.
 */

export const ATLAS_TYPES = ['user', 'project', 'session', 'memory', 'tag', 'kind', 'source'] as const;
export type AtlasType = (typeof ATLAS_TYPES)[number];
export const T: Record<AtlasType, number> = { user: 0, project: 1, session: 2, memory: 3, tag: 4, kind: 5, source: 6 };
/** Types that are hubs: shared by many nodes, owned by none. */
export const isHub = (t: number) => t >= T.tag;

/** Bit flags per node. */
export const FLAG = { error: 1, pinned: 2, shared: 4 } as const;
/** Edge kinds, the third number of each edge triple. */
export const EDGE = { tree: 0, relation: 1, hub: 2 } as const;

export const ATLAS_LIMITS = { sessionsPerProject: 12, memoriesPerProject: 40, sharedPerUser: 60, tags: 200, kinds: 40, sources: 40, nodes: 40_000 };

export type AtlasInput = {
  users: { id: string; name: string | null; email: string | null }[];
  projects: { id: string; userId: string; name: string; status: string | null; records: number; sessions: number; logs: number; errors: number; lastActiveAt: number }[];
  /** Newest first. */
  sessions: { projectId: string; key: string; title: string | null; records: number }[];
  /** Pinned first, then newest. `projectId` null: a shared memory of the user. */
  memories: { id: string; userId: string; projectId: string | null; title: string; kind: string | null; pinned: boolean; tags?: string[] }[];
  memoryLinks: { from: string; to: string; relation: string }[];
  kinds: { projectId: string; kind: string; count: number }[];
  /** Log lines per project and source. */
  sources?: { projectId: string; source: string; count: number }[];
};

export type Atlas = {
  /** Node id (user / project / memory id, "projectId:key" for a session, "tag:x", "kind:x", "source:x" for a hub). */
  id: string[];
  type: number[];
  label: string[];
  /** What the side panel says under the label. */
  info: string[];
  /** Index of the user the node belongs to (-1 for hubs). */
  owner: number[];
  /** Studio page of the node ("" for none). */
  href: string[];
  x: number[];
  y: number[];
  size: number[];
  flags: number[];
  /** Triples: a, b, edge kind. */
  edges: number[];
  stats: { users: number; projects: number; sessions: number; memories: number; hubs: { tag: number; kind: number; source: number }; links: number; dropped: { sessions: number; memories: number } };
};

/** A stable number in [-0.5, 0.5) from a string. */
function jitter(s: string, salt: number) {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000 - 0.5;
}

const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const PACK = 1.15;

/** A disk to place: its radius, and how to place its own content once its centre is known. */
type Disk = { r: number; place: (x: number, y: number) => void };

/**
 * Pack disks on a spiral around (x, y), biggest first: disk k sits at angle k·golden, at the radius that holds
 * the area of the disks before it. `hole` keeps the middle free (for the parent node itself). Returns the radius used.
 */
function spiral(disks: Disk[], hole: number) {
  const order = [...disks].sort((a, b) => b.r - a.r);
  let area = hole * hole, outer = hole;
  order.forEach((d, k) => {
    area += d.r * d.r;
    const rr = PACK * Math.sqrt(area);
    const r = Math.max(rr - d.r, hole + d.r);
    const t = k * GOLDEN;
    outer = Math.max(outer, r + d.r);
    d.place = ((place, rad, ang) => (x: number, y: number) => place(x + Math.cos(ang) * rad, y + Math.sin(ang) * rad))(d.place, r, t);
  });
  return { order, outer };
}

export function buildAtlas(input: AtlasInput, opts: { sessionsPerProject?: number; memoriesPerProject?: number } = {}): Atlas {
  const lim = { ...ATLAS_LIMITS, ...opts };
  const a: Atlas = {
    id: [], type: [], label: [], info: [], owner: [], href: [], x: [], y: [], size: [], flags: [], edges: [],
    stats: { users: 0, projects: 0, sessions: 0, memories: 0, hubs: { tag: 0, kind: 0, source: 0 }, links: 0, dropped: { sessions: 0, memories: 0 } },
  };
  const add = (id: string, type: AtlasType, label: string, info: string, owner: number, href: string, size: number, flags = 0) => {
    const i = a.id.length;
    a.id.push(id); a.type.push(T[type]); a.label.push(label); a.info.push(info); a.owner.push(owner); a.href.push(href);
    a.x.push(0); a.y.push(0); a.size.push(size); a.flags.push(flags);
    return i;
  };
  const at = (i: number, x: number, y: number) => { a.x[i] = x; a.y[i] = y; };
  const edge = (i: number, j: number, kind: number) => a.edges.push(i, j, kind);
  const full = () => a.id.length >= lim.nodes;

  // Group children by parent.
  const projectsOf = new Map<string, AtlasInput['projects']>();
  for (const p of input.projects) (projectsOf.get(p.userId) ?? projectsOf.set(p.userId, []).get(p.userId)!).push(p);
  const sessionsOf = new Map<string, AtlasInput['sessions']>();
  for (const s of input.sessions) (sessionsOf.get(s.projectId) ?? sessionsOf.set(s.projectId, []).get(s.projectId)!).push(s);
  const memOfProject = new Map<string, AtlasInput['memories']>(), sharedOf = new Map<string, AtlasInput['memories']>();
  for (const m of input.memories) {
    const map = m.projectId ? memOfProject : sharedOf, k = m.projectId ?? m.userId;
    (map.get(k) ?? map.set(k, []).get(k)!).push(m);
  }

  const memIndex = new Map<string, number>(), projectIndex = new Map<string, number>();
  const users = input.users.filter(u => projectsOf.has(u.id) || sharedOf.has(u.id));
  // Most active users first, so the cap (if reached) drops the quiet ones.
  const weightOf = (u: { id: string }) => (projectsOf.get(u.id) ?? []).reduce((s, p) => s + p.records + 1, 0) + (sharedOf.get(u.id)?.length ?? 0);
  users.sort((x, y) => weightOf(y) - weightOf(x));

  /** A cluster of leaves (sessions, memories) around a centre node. */
  const leaves = (centre: number, kids: number[], hole: number): Disk => {
    const r = hole + 1.1 * Math.sqrt(kids.length + 1) + 0.6;
    return {
      r, place: (x, y) => {
        at(centre, x, y);
        kids.forEach((k, i) => {
          const rr = hole + 1.1 * Math.sqrt(i + 0.5), t = i * GOLDEN;
          at(k, x + Math.cos(t) * rr, y + Math.sin(t) * rr);
        });
      },
    };
  };

  const userDisks: Disk[] = [];
  for (const u of users) {
    if (full()) break;
    const ui = add(u.id, 'user', u.name || u.email || 'Người dùng', u.email ?? '', -1, `/admin/brain/${u.id}`, 0);
    a.owner[ui] = ui;
    a.stats.users++;
    const projects = projectsOf.get(u.id) ?? [];
    a.size[ui] = Math.min(26, 10 + Math.sqrt(projects.length) * 2.4);

    const children: Disk[] = [];
    // The user's shared memories sit around the user node, in the middle of its projects.
    const shared = (sharedOf.get(u.id) ?? []);
    const sharedKids: number[] = [];
    for (const m of shared) {
      if (sharedKids.length >= lim.sharedPerUser || full()) { a.stats.dropped.memories++; continue; }
      const mi = add(m.id, 'memory', m.title, `Memory dùng chung${m.kind ? ` · ${m.kind}` : ''}`, ui, `/admin/brain/${u.id}?tab=memory&q=${encodeURIComponent(m.title)}`, m.pinned ? 4 : 3, FLAG.shared | (m.pinned ? FLAG.pinned : 0));
      memIndex.set(m.id, mi); sharedKids.push(mi); a.stats.memories++;
      edge(ui, mi, EDGE.tree);
    }
    const hub = leaves(ui, sharedKids, 2.2);

    for (const p of projects) {
      if (full()) break;
      const pi = add(p.id, 'project', p.name,
        [p.status, `${p.sessions} phiên`, `${p.records} bản ghi`, `${p.logs} nhật ký`, p.errors ? `${p.errors} lỗi trong 24 giờ` : ''].filter(Boolean).join(' · '),
        ui, `/admin/brain/${u.id}/${p.id}`, Math.min(14, 5 + Math.sqrt(p.records) * 0.45), p.errors ? FLAG.error : 0);
      projectIndex.set(p.id, pi); a.stats.projects++;
      edge(ui, pi, EDGE.tree);
      const kids: number[] = [];
      const sessions = sessionsOf.get(p.id) ?? [];
      sessions.forEach((s, n) => {
        if (n >= lim.sessionsPerProject || full()) { a.stats.dropped.sessions++; return; }
        const si = add(`${p.id}:${s.key}`, 'session', s.title || s.key, `Phiên ${s.key} · ${s.records} bản ghi`, ui,
          `/admin/brain/${u.id}/${p.id}?tab=data&session=${encodeURIComponent(s.key)}`, 2.5);
        kids.push(si); a.stats.sessions++;
        edge(pi, si, EDGE.tree);
      });
      (memOfProject.get(p.id) ?? []).forEach((m, n) => {
        if (n >= lim.memoriesPerProject || full()) { a.stats.dropped.memories++; return; }
        const mi = add(m.id, 'memory', m.title, `Memory của dự án${m.kind ? ` · ${m.kind}` : ''}`, ui,
          `/admin/brain/${u.id}?tab=memory&q=${encodeURIComponent(m.title)}`, m.pinned ? 4 : 3, m.pinned ? FLAG.pinned : 0);
        memIndex.set(m.id, mi); kids.push(mi); a.stats.memories++;
        edge(pi, mi, EDGE.tree);
      });
      children.push(leaves(pi, kids, 1.6));
    }

    // Shared cluster in the middle, projects spiralling out around it.
    const { order, outer } = spiral(children, hub.r);
    userDisks.push({ r: outer, place: (x, y) => { hub.place(x, y); for (const d of order) d.place(x, y); } });
  }

  // Users around the centre.
  const { order } = spiral(userDisks, 0);
  for (const d of order) d.place(0, 0);

  // Links between memories that are both on the map.
  for (const l of input.memoryLinks) {
    const i = memIndex.get(l.from), j = memIndex.get(l.to);
    if (i !== undefined && j !== undefined && i !== j) { edge(i, j, EDGE.relation); a.stats.links++; }
  }

  /*
   * Hubs: what nodes have in common across projects and users, the links that group the map (Obsidian's tag nodes).
   * Memory tags (#tag), record kinds and log sources. A hub is drawn only when at least two nodes share it, and sits
   * at the centre of the nodes it ties, so the force layout pulls them together from there.
   */
  const hubs = (type: 'tag' | 'kind' | 'source', rows: { node: number; key: string; count: number }[], max: number, label: (k: string) => string, info: (total: number, uses: number) => string) => {
    const totals = new Map<string, { total: number; nodes: Set<number> }>();
    for (const r of rows) {
      if (!r.key) continue;
      const cur = totals.get(r.key) ?? totals.set(r.key, { total: 0, nodes: new Set() }).get(r.key)!;
      cur.total += r.count; cur.nodes.add(r.node);
    }
    const top = [...totals].filter(([, v]) => v.nodes.size >= 2)
      .sort((x, y) => y[1].nodes.size - x[1].nodes.size || y[1].total - x[1].total || x[0].localeCompare(y[0])).slice(0, max);
    for (const [k, v] of top) {
      if (full()) break;
      const hi = add(`${type}:${k}`, type, label(k), info(v.total, v.nodes.size), -1, '', Math.min(12, 4 + Math.sqrt(v.nodes.size) * 1.2));
      let sx = 0, sy = 0;
      for (const j of v.nodes) { sx += a.x[j]; sy += a.y[j]; edge(j, hi, EDGE.hub); }
      at(hi, sx / v.nodes.size + jitter(k, 1) * 4, sy / v.nodes.size + jitter(k, 2) * 4);
      a.stats.hubs[type]++;
    }
  };
  hubs('tag', input.memories.flatMap(m => (memIndex.has(m.id) ? (m.tags ?? []).map(t => ({ node: memIndex.get(m.id)!, key: t.toLowerCase(), count: 1 })) : [])),
    lim.tags, k => `#${k}`, (_, n) => `Thẻ · ${n} memory`);
  hubs('kind', input.kinds.flatMap(k => (projectIndex.has(k.projectId) ? [{ node: projectIndex.get(k.projectId)!, key: k.kind, count: k.count }] : [])),
    lim.kinds, k => k, (t, n) => `Loại bản ghi · ${n} dự án · ${t.toLocaleString('vi-VN')} bản ghi`);
  hubs('source', (input.sources ?? []).flatMap(k => (projectIndex.has(k.projectId) ? [{ node: projectIndex.get(k.projectId)!, key: k.source, count: k.count }] : [])),
    lim.sources, k => k, (t, n) => `Nguồn log · ${n} dự án · ${t.toLocaleString('vi-VN')} dòng`);

  // Round positions: smaller payload, no visible difference.
  for (let i = 0; i < a.x.length; i++) { a.x[i] = Math.round(a.x[i] * 100) / 100; a.y[i] = Math.round(a.y[i] * 100) / 100; }
  return a;
}
