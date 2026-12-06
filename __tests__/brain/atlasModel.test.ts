import { describe, expect, it } from 'vitest';
import { buildAtlas, EDGE, T } from '@/features/admin/lib/brainAtlas';
import { AtlasModel, type Added } from '@/features/admin/lib/atlasModel';

const base = () => buildAtlas({
  users: [{ id: 'u1', name: 'An', email: null }],
  projects: [{ id: 'p1', userId: 'u1', name: 'Revit', status: null, records: 1, sessions: 0, logs: 0, errors: 0, lastActiveAt: 0 }],
  sessions: [],
  memories: [
    { id: 'm1', userId: 'u1', projectId: 'p1', title: 'A', kind: null, pinned: false, tags: ['bim'] },
    { id: 'm2', userId: 'u1', projectId: null, title: 'B', kind: null, pinned: false, tags: ['bim'] },
  ],
  memoryLinks: [], kinds: [],
});
const fresh = (): Added => ({ nodes: [], edges: [] });

describe('AtlasModel', () => {
  it('adds a new user and project at the end, linked user → project', () => {
    const m = new AtlasModel(base());
    const n0 = m.size, out = fresh();
    const p = m.project('u2', 'Bình', { id: 'p2', name: 'Cầu' }, out);
    expect(p).toBe(n0 + 1);
    expect(m.type[n0]).toBe(T.user);
    expect(m.label[n0]).toBe('Bình');
    expect(out.nodes).toEqual([{ i: n0, parent: -1 }, { i: n0 + 1, parent: n0 }]);
    expect(out.edges).toEqual([[n0, n0 + 1, EDGE.tree]]);
    expect(m.owner[p]).toBe(n0);
    expect(m.stats.users).toBe(2);
  });

  it('adds a session once, under its project', () => {
    const m = new AtlasModel(base());
    const p = m.find('p1')!;
    const out = fresh();
    const s = m.session('u1', p, 'p1', 's9', out);
    expect(m.session('u1', p, 'p1', 's9', out)).toBe(s);
    expect(out.nodes).toHaveLength(1);
    expect(m.href[s]).toBe('/admin/brain/u1/p1?tab=data&session=s9');
  });

  it('ties a new memory to the tag hubs it shares, and updates a known one in place', () => {
    const m = new AtlasModel(base());
    const hub = m.find('tag:bim')!;
    expect(hub).toBeDefined();
    const out = fresh();
    const i = m.memory('u1', 'An', { id: 'm3', projectId: 'p1', title: 'C', kind: null, pinned: true, tags: ['BIM'] }, out)!;
    expect(out.edges).toContainEqual([i, hub, EDGE.hub]);
    const again = fresh();
    expect(m.memory('u1', 'An', { id: 'm3', projectId: 'p1', title: 'C2', kind: null, pinned: true, tags: ['bim'] }, again)).toBe(i);
    expect(m.label[i]).toBe('C2');
    expect(again.nodes).toHaveLength(0);
  });

  it('removes a project with what hangs under it', () => {
    const m = new AtlasModel(base());
    const out = fresh();
    m.session('u1', m.find('p1')!, 'p1', 's1', out);
    const removed = m.remove('p1');
    expect(removed.map(i => m.id[i]).sort()).toEqual(['m1', 'p1', 'p1:s1']);
    expect(m.find('p1')).toBeUndefined();
    expect(m.find('m2')).toBeDefined();
    expect(m.remove('p1')).toEqual([]);
  });
});
