import { EDGE, FLAG, T, type Atlas, type AtlasType } from './brainAtlas';

/*
 * The atlas as it changes: the arrays brainAtlas built, plus what live events add (users, projects, sessions,
 * memories, links) and remove. Indexes only grow, so graph keys, the worker's arrays and these stay aligned;
 * a removed node keeps its index and is marked gone. Pure: the map turns what each call returns into graph
 * nodes, worker updates and animation.
 */

export type Added = { nodes: { i: number; parent: number }[]; edges: [number, number, number][] };

export class AtlasModel {
  id: string[]; type: number[]; label: string[]; info: string[]; owner: number[]; href: string[]; flags: number[];
  adj: number[][];
  gone: Set<number> = new Set();
  stats: Atlas['stats'];
  private index: Map<string, number>;

  constructor(a: Atlas) {
    this.id = [...a.id]; this.type = [...a.type]; this.label = [...a.label]; this.info = [...a.info];
    this.owner = [...a.owner]; this.href = [...a.href]; this.flags = [...a.flags];
    this.stats = structuredClone(a.stats);
    this.index = new Map(a.id.map((id, i) => [id, i]));
    this.adj = Array.from({ length: a.id.length }, () => []);
    for (let e = 0; e < a.edges.length; e += 3) { this.adj[a.edges[e]].push(a.edges[e + 1]); this.adj[a.edges[e + 1]].push(a.edges[e]); }
  }

  get size() { return this.id.length; }
  find(id: string) { const i = this.index.get(id); return i === undefined || this.gone.has(i) ? undefined : i; }

  private add(id: string, type: AtlasType, label: string, info: string, owner: number, href: string, flags: number, parent: number, out: Added) {
    const i = this.id.length;
    this.id.push(id); this.type.push(T[type]); this.label.push(label); this.info.push(info);
    this.owner.push(owner < 0 ? i : owner); this.href.push(href); this.flags.push(flags); this.adj.push([]);
    this.index.set(id, i);
    out.nodes.push({ i, parent });
    if (parent >= 0) this.link(parent, i, EDGE.tree, out);
    return i;
  }

  /** Link two nodes once; returns whether the link is new. */
  link(a: number, b: number, kind: number, out: Added) {
    if (a === b || this.adj[a].includes(b)) return false;
    this.adj[a].push(b); this.adj[b].push(a);
    out.edges.push([a, b, kind]);
    return true;
  }

  user(userId: string, name: string | null, out: Added) {
    const have = this.find(userId);
    if (have !== undefined) return have;
    this.stats.users++;
    return this.add(userId, 'user', name || 'Người dùng', '', -1, `/admin/brain/${userId}`, 0, -1, out);
  }

  project(userId: string, userName: string | null, p: { id: string; name: string; status?: string | null }, out: Added) {
    const have = this.find(p.id);
    if (have !== undefined) {
      if (p.name && this.label[have] !== p.name) this.label[have] = p.name;
      return have;
    }
    const u = this.user(userId, userName, out);
    this.stats.projects++;
    return this.add(p.id, 'project', p.name, p.status ? `${p.status} · mới` : 'Dự án mới', u, `/admin/brain/${userId}/${p.id}`, 0, u, out);
  }

  session(userId: string, projectIdx: number, projectId: string, key: string, out: Added) {
    const id = `${projectId}:${key}`;
    const have = this.find(id);
    if (have !== undefined) return have;
    this.stats.sessions++;
    return this.add(id, 'session', key, `Phiên ${key}`, this.owner[projectIdx], `/admin/brain/${userId}/${projectId}?tab=data&session=${encodeURIComponent(key)}`, 0, projectIdx, out);
  }

  /** A memory written or changed: added under its project (or its user, when shared), tied to the tag hubs it uses. */
  memory(userId: string, userName: string | null, m: { id: string; projectId: string | null; title: string; kind: string | null; pinned: boolean; tags: string[] }, out: Added) {
    const have = this.find(m.id);
    if (have !== undefined) {
      this.label[have] = m.title;
      for (const t of m.tags) { const h = this.find(`tag:${t.toLowerCase()}`); if (h !== undefined) this.link(have, h, EDGE.hub, out); }
      return have;
    }
    const parent = m.projectId ? this.find(m.projectId) : this.user(userId, userName, out);
    if (parent === undefined) return undefined;
    this.stats.memories++;
    const i = this.add(m.id, 'memory', m.title, `${m.projectId ? 'Memory của dự án' : 'Memory dùng chung'}${m.kind ? ` · ${m.kind}` : ''}`, this.owner[parent],
      `/admin/brain/${userId}?tab=memory&q=${encodeURIComponent(m.title)}`, (m.pinned ? FLAG.pinned : 0) | (m.projectId ? 0 : FLAG.shared), parent, out);
    for (const t of m.tags) { const h = this.find(`tag:${t.toLowerCase()}`); if (h !== undefined) this.link(i, h, EDGE.hub, out); }
    return i;
  }

  /** Remove a node and, for a project, the sessions and memories under it. Returns what was removed. */
  remove(id: string) {
    const i = this.find(id);
    if (i === undefined) return [];
    const out = [i];
    if (this.type[i] === T.project) for (const j of this.adj[i]) if (this.type[j] === T.session || this.type[j] === T.memory) out.push(j);
    for (const j of out) {
      this.gone.add(j);
      const t = this.type[j];
      if (t === T.project) this.stats.projects--; else if (t === T.session) this.stats.sessions--; else if (t === T.memory) this.stats.memories--;
    }
    return out;
  }
}
