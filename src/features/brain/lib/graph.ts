/*
 * The "brain" view: a user's projects as one network. Pure: takes counts already read from the DB.
 *
 * Nodes: projects, their latest sessions, files and memories, and two kinds of hubs that several projects can share,
 * record kinds ("decision", "todo"…) and log sources ("revit-addin", "ci"…). The hubs are what tie
 * projects together, so the picture reads as one brain instead of separate trees.
 */

export type GraphNodeType = 'project' | 'session' | 'file' | 'memory' | 'kind' | 'source';

export type GraphNode = {
  id: string;
  type: GraphNodeType;
  label: string;
  /** Records (projects, sessions) or uses (hubs): sets the node's size. */
  weight: number;
  href?: string;
  /** Projects: status as the client sent it. */
  status?: string | null;
  /** Projects, sessions: last activity, already formatted ("2 giờ trước"). */
  active?: string;
  /** Projects: counts. Sessions: records only. */
  sessions?: number;
  records?: number;
  logs?: number;
  /** Projects: WARN and ERROR log lines. */
  alerts?: { warn: number; error: number };
  /** Hubs: how many projects use it. */
  projects?: number;
  /** Files: bytes, content type, and the URL that downloads it. */
  size?: number;
  mime?: string;
  download?: string;
  /** Memories: kind, whether pinned, and the start of the text. */
  memoryKind?: string;
  pinned?: boolean;
  excerpt?: string;
};

/** `relation` is set on a link between two memories (causes, supersedes, related, branch), read source → target. */
export type GraphLink = { source: string; target: string; weight: number; relation?: string; condition?: string | null };

export type GraphInput = {
  projects: { id: string; name: string; status: string | null; active: string; sessions: number; records: number; logs: number }[];
  /** Newest first. */
  sessions: { projectId: string; key: string; title: string | null; active: string; records: number }[];
  kinds: { projectId: string; kind: string; count: number }[];
  sources: { projectId: string; source: string; count: number }[];
  alerts: { projectId: string; level: 'WARN' | 'ERROR'; count: number }[];
  /** Newest first. `session` is the session key, if the file belongs to one. */
  files?: { id: string; projectId: string; session: string | null; name: string; size: number; mime: string; active: string }[];
  /** Pinned first, then the latest changed. Shared memories (no project) are not drawn. */
  memories?: { id: string; projectId: string; title: string; kind: string; pinned: boolean; excerpt: string; active: string }[];
  /** Links between memories; drawn when both ends are on the map. */
  memoryLinks?: { from: string; to: string; relation: string; condition: string | null }[];
};

export const GRAPH_LIMITS = { sessionsPerProject: 6, sessions: 300, filesPerProject: 6, files: 300, memoriesPerProject: 8, memories: 250, hubs: 30 };

export const nodeId = {
  project: (id: string) => `p:${id}`,
  session: (projectId: string, key: string) => `s:${projectId}:${key}`,
  file: (id: string) => `f:${id}`,
  memory: (id: string) => `m:${id}`,
  kind: (kind: string) => `k:${kind}`,
  source: (source: string) => `src:${source}`,
};

type HubRow = { projectId: string; key: string; count: number };

/** The most used hub keys with their totals, at most GRAPH_LIMITS.hubs. */
function topHubs(rows: HubRow[]) {
  const totals = new Map<string, number>();
  for (const r of rows) totals.set(r.key, (totals.get(r.key) ?? 0) + r.count);
  return new Map([...totals].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, GRAPH_LIMITS.hubs));
}

export function buildBrainGraph(input: GraphInput, href: (path: string) => string): { nodes: GraphNode[]; links: GraphLink[] } {
  const nodes: GraphNode[] = [];
  const links: GraphLink[] = [];
  const projects = new Set(input.projects.map(p => p.id));

  const alertOf = new Map<string, { warn: number; error: number }>();
  for (const a of input.alerts) {
    const cur = alertOf.get(a.projectId) ?? { warn: 0, error: 0 };
    if (a.level === 'ERROR') cur.error += a.count; else cur.warn += a.count;
    alertOf.set(a.projectId, cur);
  }

  for (const p of input.projects) {
    nodes.push({
      id: nodeId.project(p.id), type: 'project', label: p.name, weight: p.records, href: href(`/${p.id}`),
      status: p.status, active: p.active, sessions: p.sessions, records: p.records, logs: p.logs,
      alerts: alertOf.get(p.id) ?? { warn: 0, error: 0 },
    });
  }

  const perProject = new Map<string, number>();
  let sessionCount = 0;
  for (const s of input.sessions) {
    if (!projects.has(s.projectId) || sessionCount >= GRAPH_LIMITS.sessions) continue;
    const n = perProject.get(s.projectId) ?? 0;
    if (n >= GRAPH_LIMITS.sessionsPerProject) continue;
    perProject.set(s.projectId, n + 1);
    sessionCount++;
    const id = nodeId.session(s.projectId, s.key);
    nodes.push({
      id, type: 'session', label: s.title || s.key, weight: s.records, records: s.records, active: s.active,
      href: href(`/${s.projectId}/sessions/${encodeURIComponent(s.key)}`),
    });
    links.push({ source: nodeId.project(s.projectId), target: id, weight: 1 });
  }

  // Files hang off their session when it is on the map, else off the project.
  const shown = new Set(nodes.map(n => n.id));
  const filesPer = new Map<string, number>();
  let fileCount = 0;
  for (const f of input.files ?? []) {
    if (!projects.has(f.projectId) || fileCount >= GRAPH_LIMITS.files) continue;
    const n = filesPer.get(f.projectId) ?? 0;
    if (n >= GRAPH_LIMITS.filesPerProject) continue;
    filesPer.set(f.projectId, n + 1);
    fileCount++;
    const id = nodeId.file(f.id);
    nodes.push({
      id, type: 'file', label: f.name, weight: f.size, size: f.size, mime: f.mime, active: f.active,
      href: href(`/${f.projectId}?tab=files`), download: `/api/brain-site/projects/${encodeURIComponent(f.projectId)}/files/${f.id}`,
    });
    const session = f.session ? nodeId.session(f.projectId, f.session) : null;
    links.push({ source: session && shown.has(session) ? session : nodeId.project(f.projectId), target: id, weight: 1 });
  }

  // Memories hang off their project: what the project "knows".
  const memoriesPer = new Map<string, number>();
  let memoryCount = 0;
  // Linked memories first (stable otherwise), so the chains between them make it onto the map.
  const linked = new Set((input.memoryLinks ?? []).flatMap(l => [l.from, l.to]));
  const memories = [...(input.memories ?? [])].sort((a, b) => Number(linked.has(b.id)) - Number(linked.has(a.id)));
  for (const m of memories) {
    if (!projects.has(m.projectId) || memoryCount >= GRAPH_LIMITS.memories) continue;
    const n = memoriesPer.get(m.projectId) ?? 0;
    if (n >= GRAPH_LIMITS.memoriesPerProject) continue;
    memoriesPer.set(m.projectId, n + 1);
    memoryCount++;
    const id = nodeId.memory(m.id);
    nodes.push({
      id, type: 'memory', label: m.title, weight: m.pinned ? 2 : 1, memoryKind: m.kind, pinned: m.pinned, excerpt: m.excerpt, active: m.active,
      href: href(`/memory/${m.id}`),
    });
    links.push({ source: nodeId.project(m.projectId), target: id, weight: 1 });
  }
  const shownIds = new Set(nodes.map(n => n.id));
  for (const l of input.memoryLinks ?? []) {
    const a = nodeId.memory(l.from), b = nodeId.memory(l.to);
    if (shownIds.has(a) && shownIds.has(b)) links.push({ source: a, target: b, weight: 1, relation: l.relation, condition: l.condition });
  }

  const hubs = (rows: HubRow[], type: 'kind' | 'source', idOf: (k: string) => string) => {
    const valid = rows.filter(r => projects.has(r.projectId) && r.key);
    const top = topHubs(valid);
    const users = new Map<string, number>();
    for (const r of valid) {
      if (!top.has(r.key)) continue;
      users.set(r.key, (users.get(r.key) ?? 0) + 1);
      links.push({ source: nodeId.project(r.projectId), target: idOf(r.key), weight: r.count });
    }
    for (const [k, total] of top) {
      nodes.push({ id: idOf(k), type, label: k, weight: total, projects: users.get(k) ?? 0 });
    }
  };
  hubs(input.kinds.map(r => ({ projectId: r.projectId, key: r.kind, count: r.count })), 'kind', nodeId.kind);
  hubs(input.sources.map(r => ({ projectId: r.projectId, key: r.source, count: r.count })), 'source', nodeId.source);

  return { nodes, links };
}

/**
 * The cheapest route between two nodes over `links` (both ways), through `allowed` nodes only when given: a link
 * between memories (a reason, a consequence…) costs 1, any other hop 1.5, so a route along what memories say about
 * each other wins over one through a shared project. null when they do not connect. For the map's path mode.
 */
export function routeBetween(links: GraphLink[], from: string, to: string, allowed?: Set<string>): string[] | null {
  if (from === to) return [from];
  const adj = new Map<string, { to: string; cost: number }[]>();
  const add = (a: string, b: string, cost: number) => (adj.get(a) ?? adj.set(a, []).get(a)!).push({ to: b, cost });
  for (const l of links) {
    if (allowed && (!allowed.has(l.source) || !allowed.has(l.target))) continue;
    const cost = l.relation ? 1 : 1.5;
    add(l.source, l.target, cost); add(l.target, l.source, cost);
  }
  const dist = new Map([[from, 0]]), prev = new Map<string, string>(), done = new Set<string>();
  // The map holds a few thousand nodes at most: a sorted queue is enough.
  const queue: [number, string][] = [[0, from]];
  while (queue.length) {
    const [d, id] = queue.shift()!;
    if (done.has(id)) continue;
    done.add(id);
    if (id === to) break;
    for (const e of adj.get(id) ?? []) {
      const nd = d + e.cost;
      if (nd < (dist.get(e.to) ?? Infinity)) {
        dist.set(e.to, nd); prev.set(e.to, id);
        let k = queue.findIndex(q => q[0] > nd);
        if (k < 0) k = queue.length;
        queue.splice(k, 0, [nd, e.to]);
      }
    }
  }
  if (!prev.has(to)) return null;
  const route = [to];
  while (route.at(-1) !== from) route.push(prev.get(route.at(-1)!)!);
  return route.reverse();
}
