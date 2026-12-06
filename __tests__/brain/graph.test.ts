import { describe, expect, it } from 'vitest';
import { buildBrainGraph, GRAPH_LIMITS, nodeId, routeBetween, type GraphInput } from '@/features/brain/lib/graph';

const href = (p: string) => `/brain${p}`;
const project = (id: string, name = id) => ({ id, name, status: null, active: 'vừa xong', sessions: 0, records: 3, logs: 0 });
const empty: GraphInput = { projects: [], sessions: [], kinds: [], sources: [], alerts: [] };

describe('buildBrainGraph', () => {
  it('links projects through the hubs they share', () => {
    const g = buildBrainGraph({
      ...empty,
      projects: [project('a'), project('b')],
      kinds: [{ projectId: 'a', kind: 'todo', count: 2 }, { projectId: 'b', kind: 'todo', count: 3 }],
      sources: [{ projectId: 'a', source: 'revit-addin', count: 5 }],
    }, href);
    const hub = g.nodes.find(n => n.id === nodeId.kind('todo'))!;
    expect(hub).toMatchObject({ type: 'kind', weight: 5, projects: 2 });
    expect(g.links.filter(l => l.target === hub.id).map(l => l.source).sort()).toEqual([nodeId.project('a'), nodeId.project('b')]);
    expect(g.nodes.find(n => n.id === nodeId.source('revit-addin'))?.type).toBe('source');
    expect(g.nodes.find(n => n.id === nodeId.project('a'))?.href).toBe('/brain/a');
  });

  it('keeps the newest sessions per project and encodes their keys', () => {
    const sessions = Array.from({ length: GRAPH_LIMITS.sessionsPerProject + 3 }, (_, i) => (
      { projectId: 'a', key: `k ${i}`, title: i === 0 ? 'Đầu tiên' : null, active: 'vừa xong', records: i }));
    const g = buildBrainGraph({ ...empty, projects: [project('a')], sessions }, href);
    const s = g.nodes.filter(n => n.type === 'session');
    expect(s).toHaveLength(GRAPH_LIMITS.sessionsPerProject);
    expect(s[0]).toMatchObject({ label: 'Đầu tiên', href: '/brain/a/sessions/k%200', records: 0 });
    expect(s[1].label).toBe('k 1');
  });

  it('counts warnings and errors per project and drops rows of unknown projects or empty keys', () => {
    const g = buildBrainGraph({
      ...empty,
      projects: [project('a'), project('b')],
      alerts: [{ projectId: 'a', level: 'WARN', count: 1 }, { projectId: 'a', level: 'ERROR', count: 1 }, { projectId: 'b', level: 'WARN', count: 2 }],
      kinds: [{ projectId: 'zzz', kind: 'x', count: 1 }, { projectId: 'a', kind: '', count: 1 }],
      sessions: [{ projectId: 'zzz', key: 's', title: null, active: '', records: 0 }],
    }, href);
    expect(g.nodes.find(n => n.id === nodeId.project('a'))?.alerts).toEqual({ warn: 1, error: 1 });
    expect(g.nodes.find(n => n.id === nodeId.project('b'))?.alerts).toEqual({ warn: 2, error: 0 });
    expect(g.nodes).toHaveLength(2);
    expect(g.links).toHaveLength(0);
  });

  it('hangs files off their session when it is shown, else off the project', () => {
    const file = (id: string, session: string | null) => ({ id, projectId: 'a', session, name: `${id}.pdf`, size: 2048, mime: 'application/pdf', active: 'vừa xong' });
    const g = buildBrainGraph({
      ...empty,
      projects: [project('a')],
      sessions: [{ projectId: 'a', key: 's1', title: null, active: 'vừa xong', records: 1 }],
      files: [file('f1', 's1'), file('f2', 'gone'), file('f3', null),
        ...Array.from({ length: GRAPH_LIMITS.filesPerProject }, (_, i) => file(`x${i}`, null))],
    }, href);
    const parent = (id: string) => g.links.find(l => l.target === nodeId.file(id))?.source;
    expect(parent('f1')).toBe(nodeId.session('a', 's1'));
    expect(parent('f2')).toBe(nodeId.project('a'));
    expect(parent('f3')).toBe(nodeId.project('a'));
    expect(g.nodes.filter(n => n.type === 'file')).toHaveLength(GRAPH_LIMITS.filesPerProject);
    expect(g.nodes.find(n => n.id === nodeId.file('f1'))).toMatchObject({
      label: 'f1.pdf', size: 2048, href: '/brain/a?tab=files', download: '/api/brain-site/projects/a/files/f1',
    });
  });

  it('hangs memories off their project, a few per project', () => {
    const mem = (id: string, pinned = false) => ({ id, projectId: 'a', title: `M ${id}`, kind: 'decision', pinned, excerpt: 'x', active: 'vừa xong' });
    const g = buildBrainGraph({
      ...empty, projects: [project('a')],
      memories: [mem('m0', true), ...Array.from({ length: GRAPH_LIMITS.memoriesPerProject + 2 }, (_, i) => mem(`m${i + 1}`)),
        { ...mem('gone'), projectId: 'zz' }],
    }, href);
    const m = g.nodes.filter(n => n.type === 'memory');
    expect(m).toHaveLength(GRAPH_LIMITS.memoriesPerProject);
    expect(m[0]).toMatchObject({ label: 'M m0', pinned: true, memoryKind: 'decision', href: '/brain/memory/m0' });
    expect(g.links.filter(l => l.target.startsWith('m:')).every(l => l.source === nodeId.project('a'))).toBe(true);
  });

  it('draws links between memories on the map, linked ones first', () => {
    const mem = (id: string) => ({ id, projectId: 'a', title: id, kind: 'note', pinned: false, excerpt: '', active: '' });
    const many = Array.from({ length: GRAPH_LIMITS.memoriesPerProject }, (_, i) => mem(`n${i}`));
    const g = buildBrainGraph({
      ...empty, projects: [project('a')], memories: [...many, mem('x'), mem('y')],
      memoryLinks: [{ from: 'x', to: 'y', relation: 'causes', condition: null }, { from: 'x', to: 'gone', relation: 'related', condition: null }],
    }, href);
    expect(g.nodes.some(n => n.id === nodeId.memory('x'))).toBe(true);
    expect(g.links.filter(l => l.relation)).toEqual([{ source: nodeId.memory('x'), target: nodeId.memory('y'), weight: 1, relation: 'causes', condition: null }]);
  });
});

describe('routeBetween', () => {
  const L = (source: string, target: string) => ({ source, target, weight: 1 });
  const links = [L('a', 'b'), L('b', 'c'), L('c', 'd'), L('a', 'x'), L('x', 'd')];
  it('takes the fewest hops, both ways along links', () => {
    expect(routeBetween(links, 'a', 'd')).toEqual(['a', 'x', 'd']);
    expect(routeBetween(links, 'd', 'b')).toEqual(['d', 'c', 'b']);
    expect(routeBetween(links, 'a', 'a')).toEqual(['a']);
  });
  it('prefers links between memories over a shared project', () => {
    const r = [L('m1', 'p'), L('p', 'm3'), { ...L('m1', 'm2'), relation: 'causes' }, { ...L('m2', 'm3'), relation: 'causes' }];
    expect(routeBetween(r, 'm1', 'm3')).toEqual(['m1', 'm2', 'm3']);
  });
  it('keeps to the allowed nodes and says when nothing connects', () => {
    expect(routeBetween(links, 'a', 'd', new Set(['a', 'b', 'c', 'd']))).toEqual(['a', 'b', 'c', 'd']);
    expect(routeBetween(links, 'a', 'z')).toBeNull();
  });
});
