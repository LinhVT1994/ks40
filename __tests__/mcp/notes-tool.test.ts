import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
vi.mock('@/lib/db', () => ({ db: {} }));

const now = new Date().toISOString();
const ITEMS = [
  { id: 'a', kind: 'note', text: 'Cache-aside cho #redis', quote: 'Redis là in-memory store', color: 'yellow', source: { title: 'Redis: Caching', href: '/article/redis' }, href: '/article/redis?noteId=a', pinned: true, tags: ['redis'], createdAt: now, updatedAt: now },
  { id: 'b', kind: 'highlight', text: '', quote: 'Testing pyramid', color: 'green', source: { title: 'Kiểm thử phần mềm', href: '/article/test' }, href: '/article/test?noteId=b', pinned: false, tags: [], createdAt: now, updatedAt: now },
  { id: 'c', kind: 'sticky', text: 'Mua sách DDD', quote: '', color: 'pink', source: { title: 'Bảng note', href: '/notes/board' }, href: '/notes/board', pinned: false, tags: [], createdAt: now, updatedAt: now },
];
const getNotebook = vi.fn(async (userId: string) => (userId === 'u1' ? ITEMS : []));
vi.mock('@/features/notes/server', async orig => ({ ...(await orig<typeof import('@/features/notes/server')>()), getNotebook: (id: string) => getNotebook(id) }));

const { notesTool } = await import('@/features/mcp/server/notes-tool');
type Viewer = Parameters<typeof notesTool>[0];
const viewer = (id: string) => ({ id, name: 'Rin', role: 'MEMBER' } as unknown as Viewer);
const read = async (id: string, args: Record<string, unknown> = {}) => {
  const res = await notesTool(viewer(id)).run(args) as { content: { text: string }[] };
  return res.content[0].text;
};

describe('my_notes', () => {
  it('reads only the caller\'s own notebook', async () => {
    await read('u1');
    expect(getNotebook).toHaveBeenLastCalledWith('u1');
    expect(await read('u2')).toContain('Sổ note còn trống');
  });

  it('gives an overview, pinned notes first', async () => {
    const t = await read('u1');
    expect(t).toContain('# Sổ note: 3 tờ');
    expect(t).toContain('#redis (1)');
    expect(t.indexOf('Cache-aside')).toBeLessThan(t.indexOf('Testing pyramid'));
  });

  it('searches without minding accents, and filters by kind, tag and pin', async () => {
    expect(await read('u1', { query: 'kiem thu' })).toContain('Testing pyramid');
    const sticky = await read('u1', { kind: 'sticky' });
    expect(sticky).toContain('Mua sách DDD');
    expect(sticky).not.toContain('Testing pyramid');
    expect(await read('u1', { tag: '#Redis' })).toContain('1 tờ');
    expect(await read('u1', { pinned: true })).not.toContain('Mua sách');
  });

  it('refuses a kind it does not know', async () => {
    await expect(read('u1', { kind: 'diary' })).rejects.toThrow('kind là note, highlight hoặc sticky');
  });
});
