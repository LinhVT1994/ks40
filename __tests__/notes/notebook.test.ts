import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({ db: {} }));

const { dailyReview, summarize, tagsOf, vnDay } = await import('@/features/notes/server');
const { notebookMarkdown } = await import('@/features/notes/markdown');
const { arrange, isDay, monthGrid, todayIn, pagePath, splitPagePath, boardKey, cardRef, laneOrderAt, readBoardSettings, readLanes, readNoteWidth, readTextSize } = await import('@/features/notes/lib');
const { isNoteIcon, iconText } = await import('@/features/notes/icons');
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

  it('lets boards and lanes wear only icons of the library', () => {
    expect(isNoteIcon('🚀')).toBe(true);
    expect(isNoteIcon('i:Rocket')).toBe(true);
    expect(isNoteIcon('i:NotAnIcon')).toBe(false);
    expect(isNoteIcon('<script>')).toBe(false);
    expect(isNoteIcon(42)).toBe(false);
    expect(iconText('i:Rocket')).toBe('');
    expect(iconText('🚀')).toBe('🚀');
  });

  it('keeps sizes and board settings to what is offered', () => {
    expect(readNoteWidth(9999)).toBe(480);
    expect(readNoteWidth(10)).toBe(190);
    expect(readNoteWidth(null)).toBe(248);
    expect(readTextSize('xl')).toBe('xl');
    expect(readTextSize('huge')).toBe('m');
    expect(readBoardSettings({ text: 'l', pad: 'roomy', gap: 'nope' })).toEqual({ text: 'l', pad: 'roomy', gap: 'normal', view: 'month' });
    expect(readBoardSettings({ view: 'week' }).view).toBe('week');
    expect(readBoardSettings({ view: 'year' }).view).toBe('month');
    expect(readBoardSettings('junk')).toEqual({ text: 'm', pad: 'normal', gap: 'normal', view: 'month' });
  });

  it('lays a board out again without notes overlapping', () => {
    const notes = ['yellow', 'pink', 'yellow', 'blue', 'pink', 'purple', 'green'].map((color, i) => ({ id: `n${i}`, color: color as 'yellow', width: i === 1 ? 400 : 248, height: 150, x: Math.random(), y: i * 300 }));
    for (const how of ['grid', 'spread', 'colors'] as const) {
      const at = arrange(notes, how, 1200);
      expect(at).toHaveLength(7);
      const boxes = at.map(p => ({ x: p.x * 1200, y: p.y }));
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        const wa = notes.find(n => n.id === at[i].id)!.width, wb = notes.find(n => n.id === at[j].id)!.width;
        const apart = (a.x <= b.x ? b.x - a.x >= wa : a.x - b.x >= wb) || Math.abs(a.y - b.y) >= 150;
        expect(apart, `${how}: ${i} and ${j}`).toBe(true);
      }
      at.forEach((p, i) => expect(boxes[i].x + notes.find(n => n.id === p.id)!.width).toBeLessThanOrEqual(1200));
    }
    // By colour: the yellow ones share a column.
    const byColour = arrange(notes, 'colors', 1200);
    expect(byColour.find(p => p.id === 'n0')!.x).toBe(byColour.find(p => p.id === 'n2')!.x);
  });

  it('gives status board cards short ids from the board name', () => {
    expect(boardKey('Kế hoạch tuần')).toBe('KHT');
    expect(boardKey('Tủ sách')).toBe('TS');
    expect(boardKey('Đọc sách')).toBe('DS');
    expect(boardKey('Lenote')).toBe('LEN');
    expect(boardKey('🚀 !!')).toBe('THE');
    expect(cardRef('Kế hoạch tuần', 12)).toBe('KHT-12');
    expect(cardRef('Kế hoạch tuần', null)).toBe('');
  });

  it('reads a free board page from its path, and nothing else', () => {
    expect(splitPagePath('/notes/board')).toEqual({ board: '/notes/board', page: '' });
    expect(splitPagePath('/notes/board/p/cmxpage00001abcd')).toEqual({ board: '/notes/board', page: 'cmxpage00001abcd' });
    expect(splitPagePath('/notes/board/cmxboard0001abcd/p/cmxpage00001abcd')).toEqual({ board: '/notes/board/cmxboard0001abcd', page: 'cmxpage00001abcd' });
    expect(splitPagePath('/notes/lanes/cmxboard0001abcd/p/cmxpage00001abcd')).toEqual({ board: '/notes/lanes/cmxboard0001abcd', page: 'cmxpage00001abcd' });
    expect(splitPagePath('/notes/lanes')).toBeNull();
    expect(splitPagePath('/notes/board/cmxboard0001abcd/p/')).toBeNull();
    expect(splitPagePath('/notes/board/../x')).toBeNull();
    expect(pagePath('/notes/board/abc', '')).toBe('/notes/board/abc');
    expect(pagePath('/notes/board/abc', 'p1')).toBe('/notes/board/abc/p/p1');
  });

  it('knows real days, and lays a month out in six weeks from Monday', () => {
    expect(isDay('2026-12-09')).toBe(true);
    expect(isDay('2026-02-30')).toBe(false);
    expect(isDay('2024-02-29')).toBe(true);
    expect(isDay('2026-1-9')).toBe(false);
    expect(isDay(20261209)).toBe(false);
    const dec = monthGrid(2026, 11); // 1 Dec 2026 is a Tuesday
    expect(dec).toHaveLength(42);
    expect(dec[0]).toBe('2026-11-30');
    expect(dec[1]).toBe('2026-12-01');
    expect(dec[41]).toBe('2027-01-10');
    const feb = monthGrid(2027, 1); // 1 Feb 2027 is a Monday
    expect(feb[0]).toBe('2027-02-01');
    expect(todayIn('Asia/Ho_Chi_Minh', new Date('2026-12-09T18:30:00Z'))).toBe('2026-12-10');
  });
});
