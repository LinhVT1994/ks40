import { describe, expect, it } from 'vitest';
import { ATLAS_LIMITS, buildAtlas, EDGE, FLAG, T, type AtlasInput } from '@/features/admin/lib/brainAtlas';

function world(users: number, projectsEach: number, sessionsEach: number): AtlasInput {
  const input: AtlasInput = { users: [], projects: [], sessions: [], memories: [], memoryLinks: [], kinds: [] };
  for (let u = 0; u < users; u++) {
    input.users.push({ id: `u${u}`, name: `User ${u}`, email: `u${u}@x.test` });
    input.memories.push({ id: `gm${u}`, userId: `u${u}`, projectId: null, title: `Shared ${u}`, kind: 'rule', pinned: true });
    for (let p = 0; p < projectsEach; p++) {
      const pid = `p${u}-${p}`;
      input.projects.push({ id: pid, userId: `u${u}`, name: `Project ${u}-${p}`, status: null, records: (p + 1) * 10, sessions: sessionsEach, logs: 0, errors: p === 0 ? 2 : 0, lastActiveAt: 0 });
      for (let s = 0; s < sessionsEach; s++) input.sessions.push({ projectId: pid, key: `s${s}`, title: null, records: 1 });
      input.memories.push({ id: `m${pid}`, userId: `u${u}`, projectId: pid, title: `Rule of ${pid}`, kind: null, pinned: false });
      input.kinds.push({ projectId: pid, kind: p % 2 ? 'todo' : 'decision', count: 5 });
    }
  }
  return input;
}

const dist = (a: ReturnType<typeof buildAtlas>, i: number, j: number) => Math.hypot(a.x[i] - a.x[j], a.y[i] - a.y[j]);

describe('buildAtlas', () => {
  it('turns users, projects, sessions, memories and kinds into nodes and edges', () => {
    const a = buildAtlas(world(2, 3, 2));
    expect(a.stats).toMatchObject({ users: 2, projects: 6, sessions: 12, memories: 8, hubs: { tag: 0, kind: 2, source: 0 } });
    expect(a.id.length).toBe(2 + 6 + 12 + 8 + 2);
    expect(a.edges.length % 3).toBe(0);
    const pi = a.id.indexOf('p0-0');
    expect(a.flags[pi] & FLAG.error).toBeTruthy();
    expect(a.href[pi]).toBe('/admin/brain/u0/p0-0');
    expect(a.href[a.id.indexOf('p0-0:s1')]).toBe('/admin/brain/u0/p0-0?tab=data&session=s1');
    const g = a.id.indexOf('gm1');
    expect(a.flags[g] & FLAG.shared).toBeTruthy();
    expect(a.owner[g]).toBe(a.id.indexOf('u1'));
    // Every project is tied to two kinds at most: one kind edge each here.
    const kindEdges = a.edges.filter((_, i) => i % 3 === 2 && a.edges[i] === EDGE.hub).length;
    expect(kindEdges).toBe(6);
  });

  it('puts every node at a finite position, leaves near their project, users apart', () => {
    const a = buildAtlas(world(30, 8, 6));
    expect(a.x.every(Number.isFinite) && a.y.every(Number.isFinite)).toBe(true);
    for (let e = 0; e < a.edges.length; e += 3) {
      const [i, j, k] = [a.edges[e], a.edges[e + 1], a.edges[e + 2]];
      if (k === EDGE.tree && a.type[i] === T.project) expect(dist(a, i, j)).toBeLessThan(6);
    }
    const users = a.type.flatMap((t, i) => (t === T.user ? [i] : []));
    let closest = Infinity;
    for (const i of users) for (const j of users) if (i < j) closest = Math.min(closest, dist(a, i, j));
    expect(closest).toBeGreaterThan(5);
  });

  it('keeps project clusters from piling onto each other', () => {
    const a = buildAtlas(world(1, 40, 10));
    const projects = a.type.flatMap((t, i) => (t === T.project ? [i] : []));
    let close = 0;
    for (const i of projects) for (const j of projects) if (i < j && dist(a, i, j) < 3) close++;
    expect(close).toBe(0);
  });

  it('caps sessions per project and the node total, and counts what it leaves out', () => {
    const a = buildAtlas(world(1, 2, ATLAS_LIMITS.sessionsPerProject + 5));
    expect(a.stats.sessions).toBe(2 * ATLAS_LIMITS.sessionsPerProject);
    expect(a.stats.dropped.sessions).toBe(10);
    const big = buildAtlas(world(50, 10, 10), { sessionsPerProject: 10 });
    expect(big.id.length).toBeLessThanOrEqual(ATLAS_LIMITS.nodes + 50);
    const more = buildAtlas(world(2, 2, 30), { sessionsPerProject: 30 });
    expect(more.stats.sessions).toBe(120);
  });

  it('draws a link between memories only when both are on the map', () => {
    const input = world(1, 2, 0);
    input.memoryLinks = [{ from: 'mp0-0', to: 'mp0-1', relation: 'causes' }, { from: 'mp0-0', to: 'missing', relation: 'related' }];
    const a = buildAtlas(input);
    expect(a.stats.links).toBe(1);
  });

  it('ties memories that share a tag, across users, through a tag hub placed among them', () => {
    const input = world(3, 1, 0);
    input.memories[0].tags = ['Revit', 'bim'];
    input.memories[2].tags = ['revit'];
    input.memories[4].tags = ['revit', 'solo'];
    input.sources = [{ projectId: 'p0-0', source: 'ci', count: 3 }, { projectId: 'p1-0', source: 'ci', count: 1 }, { projectId: 'p2-0', source: 'addin', count: 9 }];
    const a = buildAtlas(input);
    const tag = a.id.indexOf('tag:revit');
    expect(a.label[tag]).toBe('#revit');
    expect(a.type[tag]).toBe(T.tag);
    // "bim" and "solo" are used once: no hub. "addin" is used by one project: no hub.
    expect(a.stats.hubs).toEqual({ tag: 1, kind: 1, source: 1 });
    const linked = [] as string[];
    for (let e = 0; e < a.edges.length; e += 3) if (a.edges[e + 1] === tag) linked.push(a.id[a.edges[e]]);
    expect(linked.sort()).toEqual(['gm0', 'gm1', 'gm2']);
    // At the centre of what it ties.
    const cx = (a.x[a.id.indexOf('gm0')] + a.x[a.id.indexOf('gm1')] + a.x[a.id.indexOf('gm2')]) / 3;
    expect(Math.abs(a.x[tag] - cx)).toBeLessThan(3);
  });

  it('handles an empty world', () => {
    const a = buildAtlas({ users: [], projects: [], sessions: [], memories: [], memoryLinks: [], kinds: [] });
    expect(a.id).toEqual([]);
  });

  it('lays out 30 000 nodes quickly', () => {
    const t = performance.now();
    const a = buildAtlas(world(250, 10, 11), { sessionsPerProject: 11 });
    expect(a.id.length).toBeGreaterThan(30_000);
    expect(performance.now() - t).toBeLessThan(1500);
  });
});
