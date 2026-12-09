import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({ db: {} }));

const { dailyReview, summarize, tagsOf, vnDay } = await import('@/features/notes/server');
const { notebookMarkdown } = await import('@/features/notes/markdown');
const { laneOrderAt, readLanes } = await import('@/features/notes/lib');
type Item = import('@/features/notes/server').NotebookItem;

const DAY = 86_400_000;
const item = (id: string, over: Partial<Item> = {}): Item => ({
  id, kind: 'note', text: 'Một ý hay về cache', quote: 'Redis là in-memory store', color: 'yellow',
  source: { title: 'Redis', href: '/article/redis' }, href: `/article/redis?noteId=${id}`, pinned: false, tags: [],
  createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), ...over,
});

describe('Sổ note', () => {
  it('reads #tags from what was written, once each, in lower case', () => {
    expect(tagsOf('Ôn #Redis và #cache-aside, rồi #redis lần nữa')).toEqual(['redis', 'cache-aside']);
    expect(tagsOf('(#ý_tưởng) mới')).toEqual(['ý_tưởng']);
    expect(tagsOf('màu#fff không phải thẻ, cũng như a#b')).toEqual([]);
  });

  it('counts the days in a row with a note, up to today or yesterday', () => {
    const at = (daysAgo: number) => item(`d${daysAgo}`, { createdAt: new Date(Date.now() - daysAgo * DAY).toISOString() });
    expect(summarize([at(0), at(1), at(2), at(4)]).streak).toBe(3);
    // Nothing yet today: the streak still stands from yesterday.
    expect(summarize([at(1), at(2)]).streak).toBe(2);
    expect(summarize([at(3)]).streak).toBe(0);
    expect(summarize([at(0)]).activity[vnDay(new Date())]).toBe(1);
  });

  it('counts pins and tags for the sidebar', () => {
    const s = summarize([item('a', { pinned: true, tags: ['redis'] }), item('b', { tags: ['redis', 'db'] }), item('c')]);
    expect(s.pinned).toBe(1);
    expect(s.tags).toEqual([{ tag: 'redis', count: 2 }, { tag: 'db', count: 1 }]);
  });

  it('picks the same passages all day, others another day, and only ones worth seeing again', () => {
    const items = Array.from({ length: 20 }, (_, i) => item(`n${i}`, { updatedAt: new Date(Date.now() - i * 5 * DAY).toISOString() }));
    items.push(item('bare', { quote: '', text: 'ok' }));
    const a = dailyReview(items, 'u1', '2026-12-09');
    expect(a).toHaveLength(3);
    expect(dailyReview(items, 'u1', '2026-12-09').map(i => i.id)).toEqual(a.map(i => i.id));
    expect(a.some(i => i.id === 'bare')).toBe(false);
    const days = ['2026-12-10', '2026-12-11', '2026-12-12'].map(d => dailyReview(items, 'u1', d).map(i => i.id).join());
    expect(days.some(d => d !== a.map(i => i.id).join())).toBe(true);
  });

  it('writes the notebook as Markdown, grouped by where each note was made, with links back', () => {
    const md = notebookMarkdown([
      item('a', { pinned: true }),
      item('b', { kind: 'sticky', quote: '', text: 'Mua sách DDD', source: { title: 'Bảng note', href: '/notes/board' }, href: '/notes/board' }),
    ], { site: 'https://lenote.dev', owner: 'Rin' });
    expect(md).toContain('# Sổ note của Rin');
    expect(md).toContain('## Redis\nhttps://lenote.dev/article/redis');
    expect(md).toContain('📍 đã ghim');
    expect(md).toContain('  > Redis là in-memory store');
    expect(md).toContain('## Bảng note');
    expect(md).toContain('  Mua sách DDD');
  });

  it('reads a status board\'s lanes safely', () => {
    expect(readLanes([{ id: 'todo', name: 'Cần làm', emoji: '📝' }, { id: 1 }, 'x', { id: 'done', name: 'Xong' }]))
      .toEqual([{ id: 'todo', name: 'Cần làm', emoji: '📝' }, { id: 'done', name: 'Xong', emoji: '📝' }]);
    expect(readLanes(null)).toEqual([]);
    expect(readLanes(Array.from({ length: 12 }, (_, i) => ({ id: `l${i}`, name: `${i}` })))).toHaveLength(8);
  });

  it('puts a dropped card between its neighbours without moving them', () => {
    const lane = [{ order: 1 }, { order: 2 }, { order: 4 }];
    expect(laneOrderAt([], 0)).toBe(1);
    expect(laneOrderAt(lane, 0)).toBe(0);
    expect(laneOrderAt(lane, 1)).toBe(1.5);
    expect(laneOrderAt(lane, 2)).toBe(3);
    expect(laneOrderAt(lane, 3)).toBe(5);
  });

  it('tells a status board card\'s lane in the Markdown', () => {
    const md = notebookMarkdown([item('s', { kind: 'sticky', quote: '', text: 'Viết bài', status: '⏳ Đang làm', source: { title: 'Việc tuần này', href: '/notes/board/x' }, href: '/notes/board/x' })], { site: 'https://lenote.dev' });
    expect(md).toContain('📌 Note dán · ⏳ Đang làm');
  });
});
