import { describe, expect, it } from 'vitest';
import { looseHref, looseItem } from '@/features/notes/lib';

describe('notes written on their own', () => {
  const at = '2026-12-10T08:00:00.000Z';

  it('are listed as notes written in the notebook, opened again on the "Note mới" page', () => {
    const item = looseItem({ id: 'local-abc', content: 'Ôn <b>#Redis</b> tối nay', color: 'pink', pinned: true, createdAt: at, updatedAt: at });
    expect(item).toMatchObject({
      kind: 'note', loose: true, quote: '', color: 'pink', pinned: true,
      source: { title: 'Viết ở Sổ note', href: '/notes/new' }, href: '/notes/new?id=local-abc',
    });
    // Tags are read from the text, not the formatting round it.
    expect(item.tags).toEqual(['redis']);
  });

  it('keep an id safe in the address', () => {
    expect(looseHref('a b&c')).toBe('/notes/new?id=a%20b%26c');
    expect(looseHref()).toBe('/notes/new');
  });
});
