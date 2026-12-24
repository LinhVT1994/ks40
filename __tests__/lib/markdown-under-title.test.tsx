import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';

vi.mock('@/features/member/components/GlossaryHighlighter', () => ({
  GlossaryProvider: ({ children }: { children: React.ReactNode }) => children,
  AutoGlossaryHighlight: ({ children }: { children: React.ReactNode }) => children,
}));

import MarkdownViewer from '@/components/shared/MarkdownViewer';

const html = (underTitle: boolean) => renderToStaticMarkup(createElement(MarkdownViewer, { content: '# Cài đặt\n\nChữ\n\n## Bước 1', underTitle }));

describe('MarkdownViewer underTitle', () => {
  it('outputs "# " as an H2 with the same anchor when the page has its own H1', () => {
    const out = html(true);
    expect(out).not.toContain('<h1');
    expect(out).toMatch(/<h2 id="cai-dat"/);
    expect(out).toMatch(/<h2 id="buoc-1"/);
  });
  it('keeps the H1 elsewhere', () => {
    expect(html(false)).toMatch(/<h1 id="cai-dat"/);
  });
});
