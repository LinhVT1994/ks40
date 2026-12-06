import { describe, expect, it } from 'vitest';
import { buildTimeline, recordText } from '@/features/brain/lib/timeline';

const t = (min: number) => new Date(Date.UTC(2026, 11, 1, 8, min));
const rec = (id: string, min: number, session: string | null, kind: string | null = 'chat', data: unknown = {}) => ({ id, at: t(min), session, kind, data });

describe('recordText', () => {
  it('reads common fields and ignores non-text', () => {
    expect(recordText({ role: 'user', content: '  Vẽ   cột ' })).toBe('Vẽ cột');
    expect(recordText({ title: 'A', content: 'B' })).toBe('A');
    expect(recordText([1, 2])).toBeNull();
    expect(recordText({ n: 3 })).toBeNull();
  });
});

describe('buildTimeline', () => {
  it('groups bursts into commits, forks and merges sessions, newest first', () => {
    const { rows, branches, lanes } = buildTimeline({
      sessions: [{ key: 'a', title: 'Phiên A', startedAt: t(0), endedAt: t(40), lastAt: t(30) }],
      records: [rec('1', 0, 'a', 'chat', { content: 'Hỏi' }), rec('2', 5, 'a', 'tool'), rec('3', 6, 'a'), rec('4', 30, 'a'), rec('5', 50, null, 'status')],
      alerts: [],
    }, t(60));
    expect(rows.map(r => r.type)).toEqual(['commit', 'end', 'commit', 'commit', 'start']);
    const burst = rows[3];
    expect(burst.type === 'commit' && [burst.count, burst.text, burst.kinds]).toEqual([3, 'Hỏi', [{ kind: 'chat', count: 2 }, { kind: 'tool', count: 1 }]]);
    expect(rows[0].lane).toBe(0); // loose record on the main line
    expect(rows[1].lane).toBe(0); // merge on the main line
    expect(rows[2].lane).toBe(1);
    expect(branches).toEqual([expect.objectContaining({ session: 'a', lane: 1, first: 2, start: 4, merge: 1, open: false })]);
    expect(lanes).toBe(2);
  });

  it('puts overlapping sessions on separate lanes and reuses a lane after a merge', () => {
    const { branches, lanes } = buildTimeline({
      sessions: [
        { key: 'a', title: null, startedAt: t(0), endedAt: t(10), lastAt: t(5) },
        { key: 'b', title: null, startedAt: t(2), endedAt: null, lastAt: t(55) },
        { key: 'c', title: null, startedAt: t(20), endedAt: t(30), lastAt: t(25) },
      ],
      records: [rec('1', 5, 'a'), rec('2', 3, 'b'), rec('3', 55, 'b'), rec('4', 25, 'c')],
      alerts: [{ id: 'x', at: t(26), session: 'c', level: 'ERROR', message: 'boom', source: null }],
    }, t(60));
    const lane = Object.fromEntries(branches.map(b => [b.session, b.lane]));
    expect(lane.a).not.toBe(lane.b);
    expect(lane.c).not.toBe(lane.b);
    expect(lane.c).toBe(lane.a);
    expect(lanes).toBe(3);
    expect(branches.find(b => b.session === 'b')?.open).toBe(true);
  });
});
