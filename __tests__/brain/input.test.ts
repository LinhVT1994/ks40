import { describe, expect, it } from 'vitest';
import {
  BRAIN_LIMITS, dedupeKeyOf, levelsFrom, parseFingerprints, parseIdempotencyKey, parseListQuery, parseLogs,
  parseProjectCreate, parseProjectPatch, parseRecords, parseResolve, parseSessionKey, parseSessionPatch, resolveOutcome,
} from '@/features/brain/lib/input';

const value = <T>(r: { ok: true; value: T } | { ok: false; error: string }): T => {
  if (!r.ok) throw new Error(`expected ok, got: ${r.error}`);
  return r.value;
};

describe('fingerprints and resolve', () => {
  it('keeps order, trims and drops duplicates', () => {
    expect(value(parseFingerprints([' revit:uid:1 ', 'path:D:/a.rvt', 'revit:uid:1'], { required: true }))).toEqual(['revit:uid:1', 'path:D:/a.rvt']);
  });

  it('rejects bad lists', () => {
    expect(parseFingerprints(undefined, { required: true }).ok).toBe(false);
    expect(parseFingerprints([], { required: true }).ok).toBe(false);
    expect(parseFingerprints('revit:uid:1', { required: true }).ok).toBe(false);
    expect(parseFingerprints([1], { required: true }).ok).toBe(false);
    expect(parseFingerprints(['  '], { required: true }).ok).toBe(false);
    expect(parseFingerprints(['x'.repeat(301)], { required: true }).ok).toBe(false);
    expect(parseFingerprints(Array.from({ length: 21 }, (_, i) => `f${i}`), { required: true }).ok).toBe(false);
    expect(value(parseFingerprints(undefined, { required: false }))).toEqual([]);
  });

  it('parses a resolve request', () => {
    expect(value(parseResolve({ fingerprints: ['revit:uid:1'], name: '  Nhà   phố Q7 ' }))).toEqual({ fingerprints: ['revit:uid:1'], name: 'Nhà phố Q7' });
    expect(value(parseResolve({ fingerprints: ['revit:uid:1'] }))).toEqual({ fingerprints: ['revit:uid:1'], name: null });
    expect(parseResolve(null).ok).toBe(false);
    expect(parseResolve({ fingerprints: ['a'], name: 5 }).ok).toBe(false);
  });

  it('tells none, one and several projects apart', () => {
    expect(resolveOutcome([])).toEqual({ kind: 'none' });
    expect(resolveOutcome([{ projectId: 'a' }, { projectId: 'a' }])).toEqual({ kind: 'one', projectId: 'a' });
    expect(resolveOutcome([{ projectId: 'a' }, { projectId: 'b' }])).toEqual({ kind: 'conflict', projectIds: ['a', 'b'] });
  });
});

describe('projects and sessions', () => {
  it('needs a name to create a project', () => {
    expect(value(parseProjectCreate({ name: 'A', status: 'in_progress' }))).toEqual({ name: 'A', status: 'in_progress', fingerprints: [] });
    expect(parseProjectCreate({}).ok).toBe(false);
    expect(parseProjectCreate({ name: 'x'.repeat(121) }).ok).toBe(false);
  });

  it('patches only what is sent; status may be cleared', () => {
    expect(value(parseProjectPatch({ status: 'done' }))).toEqual({ status: 'done' });
    expect(value(parseProjectPatch({ status: null }))).toEqual({ status: null });
    expect(parseProjectPatch({ name: '' }).ok).toBe(false);
    expect(parseProjectPatch({}).ok).toBe(false);
  });

  it('checks session keys and patches', () => {
    expect(value(parseSessionKey(' 2026-12-05-01 '))).toBe('2026-12-05-01');
    expect(parseSessionKey('').ok).toBe(false);
    expect(parseSessionKey(42).ok).toBe(false);
    expect(value(parseSessionPatch({ title: 'Vẽ cột', ended: true }))).toEqual({ title: 'Vẽ cột', ended: true });
    expect(parseSessionPatch({ ended: 'yes' }).ok).toBe(false);
    expect(parseSessionPatch({}).ok).toBe(false);
  });
});

describe('records', () => {
  it('stores objects whole and reads kind from them', () => {
    const [r] = value(parseRecords({ kind: 'chat', role: 'user', content: 'Vẽ cột' }));
    expect(r.kind).toBe('chat');
    expect(r.data).toEqual({ kind: 'chat', role: 'user', content: 'Vẽ cột' });
    expect(r.size).toBe(new TextEncoder().encode(JSON.stringify(r.data)).length);
    expect(value(parseRecords([{ a: 1 }, { b: 2 }])).map(x => x.kind)).toEqual([null, null]);
  });

  it('rejects what is not a list of objects or is too big', () => {
    expect(parseRecords('text').ok).toBe(false);
    expect(parseRecords([]).ok).toBe(false);
    expect(parseRecords([{ a: 1 }, 2]).ok).toBe(false);
    expect(parseRecords([[1]]).ok).toBe(false);
    expect(parseRecords({ kind: 5 }).ok).toBe(false);
    expect(parseRecords(Array.from({ length: 101 }, () => ({}))).ok).toBe(false);
    expect(parseRecords({ blob: 'x'.repeat(BRAIN_LIMITS.recordBytes) }).ok).toBe(false);
  });
});

describe('logs', () => {
  const now = new Date('2026-12-05T10:00:00Z');

  it('defaults level and time, accepts aliases', () => {
    const [a, b] = value(parseLogs([{ message: ' Mở file ' }, { level: 'Warning', message: 'x', at: '2026-12-05T09:00:00Z', session: 's1', source: 'revit-addin', data: { id: 1 } }], now));
    expect(a).toEqual({ level: 'INFO', message: 'Mở file', source: null, data: null, at: now, session: null });
    expect(b).toMatchObject({ level: 'WARN', session: 's1', source: 'revit-addin', data: { id: 1 } });
    expect(b.at.toISOString()).toBe('2026-12-05T09:00:00.000Z');
  });

  it('rejects bad lines', () => {
    expect(parseLogs({}, now).ok).toBe(false);
    expect(parseLogs({ message: 'x', level: 'loud' }, now).ok).toBe(false);
    expect(parseLogs({ message: 'x', at: 'yesterday' }, now).ok).toBe(false);
    expect(parseLogs({ message: 'x', at: '2026-12-07T10:00:00Z' }, now).ok).toBe(false);
    expect(parseLogs({ message: 'x'.repeat(2001) }, now).ok).toBe(false);
    expect(parseLogs({ message: 'x', data: { s: 'x'.repeat(17 * 1024) } }, now).ok).toBe(false);
    expect(parseLogs(Array.from({ length: 501 }, () => ({ message: 'x' })), now).ok).toBe(false);
  });

  it('reads "at least this level"', () => {
    expect(levelsFrom('WARN')).toEqual(['WARN', 'ERROR']);
    expect(levelsFrom('DEBUG')).toHaveLength(4);
  });
});

describe('requests', () => {
  it('checks idempotency keys and makes one dedupe key per item', () => {
    expect(value(parseIdempotencyKey(null))).toBeNull();
    expect(value(parseIdempotencyKey(' abc-123 '))).toBe('abc-123');
    expect(parseIdempotencyKey('có dấu').ok).toBe(false);
    expect(parseIdempotencyKey('x'.repeat(201)).ok).toBe(false);
    expect(dedupeKeyOf('k', 2)).toBe('k:2');
    expect(dedupeKeyOf(null, 2)).toBeNull();
  });

  it('parses list queries', () => {
    const q = value(parseListQuery(new URLSearchParams('limit=10&kind=chat&level=warn&where=status:done&since=2026-12-01')));
    expect(q).toMatchObject({ limit: 10, kind: 'chat', level: 'WARN', where: { path: ['status'], value: 'done' }, order: 'desc' });
    expect(q.since?.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(value(parseListQuery(new URLSearchParams('where=meta.progress:40'))).where).toEqual({ path: ['meta', 'progress'], value: 40 });
    expect(value(parseListQuery(new URLSearchParams('where=done:true'))).where?.value).toBe(true);
    expect(value(parseListQuery(new URLSearchParams(''), { defaultOrder: 'asc' })).order).toBe('asc');
    expect(value(parseListQuery(new URLSearchParams(''))).limit).toBe(BRAIN_LIMITS.pageDefault);
  });

  it('rejects bad list queries', () => {
    for (const bad of ['limit=0', 'limit=201', 'limit=abc', 'since=soon', 'level=loud', 'where=nocolon', 'where=:x', "where=a'b:1", 'cursor=../x', 'order=up']) {
      expect(parseListQuery(new URLSearchParams(bad)).ok, bad).toBe(false);
    }
  });
});
