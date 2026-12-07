import { describe, expect, it } from 'vitest';
import { MarkdownManager } from '@tiptap/markdown';
import { VISUAL_EXTENSIONS } from '@/components/shared/editor/visual/extensions';

const mm = new MarkdownManager({ extensions: VISUAL_EXTENSIONS });
const roundTrip = (md: string) => mm.serialize(mm.parse(md));

describe('visual editor Markdown', () => {
  it.each([
    '### A & B',
    '- item & x',
    '**b & c**',
    '> q & a',
    '[x & y](https://a.b?x=1&y=2)',
    'a\\*b',
    'snake_case_word',
    'khoảng ~120MB',
    '~~gạch~~',
    '1. one\n2. two',
    '- [ ] todo\n- [x] done',
    '<iframe src="https://www.youtube.com/embed/abc" allowfullscreen></iframe>',
    'line1  \nline2',
    '> [!NOTE]\n> Ghi chú',
    '![ảnh](https://x.dev/a.png)',
    '```ts\nconst a = b && c < d;\n```',
  ])('keeps %j as it is', md => {
    expect(roundTrip(md)).toBe(md);
  });

  it('still escapes what would become markup', () => {
    const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a *b* [c](d) &amp; <div> _x_' }] }] };
    const md = mm.serialize(doc);
    expect(mm.parse(md)).toEqual(doc);
  });
});
