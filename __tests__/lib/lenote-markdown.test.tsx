import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import { MarkdownManager } from '@tiptap/markdown';
import { VISUAL_EXTENSIONS } from '@/components/shared/editor/visual/extensions';
import { ASK_TEMPLATE, COLUMNS_TEMPLATE, STEPS_TEMPLATE, TABS_TEMPLATE, imagesBlock, inSections, linkCardBlock, quoted, rehypeLenoteBlocks, whenTemplate } from '@/lib/lenote-markdown';
import { renderMarkdown } from '@/features/mcp/server/view-markdown';

const html = (md: string) => renderToStaticMarkup(createElement(ReactMarkdown, {
  remarkPlugins: [remarkGfm], rehypePlugins: [rehypeRaw, rehypeSanitize, rehypeLenoteBlocks],
}, md));
const mm = new MarkdownManager({ extensions: VISUAL_EXTENSIONS });
const card = linkCardBlock({ url: 'https://a.dev/x_(1)?a=1&b=2', title: 'A [b] *c* | d', description: 'Mô tả <b> của trang', image: 'https://a.dev/og.png?w=1&h=2' });
const PHOTOS = imagesBlock('COLUMNS', ['a.png', 'b [1].jpg', 'c.png', 'd.png'].map(name => ({ name, url: `/uploads/${name[0]}.png` })));

describe('interactive blocks', () => {
  it('makes a choice, one section per heading', () => {
    const out = html('> [!TABS] Cài AI nào?\n>\n> #### Claude Code\n> ```bash\n> # not a heading\n> ```\n>\n> #### Codex\n> hai\n> ##### nhỏ');
    expect(out).toContain('<lenote-tabs title="Cài AI nào?">');
    expect(out.match(/<lenote-section/g)).toHaveLength(2);
    expect(out).toContain('data-slug="claude-code"');
    expect(out).toContain('<h5>nhỏ</h5>');
    expect(out).not.toContain('[!TABS]');
  });

  it('gives sections with the same name their own slug', () => {
    const out = html('> [!STEPS]\n>\n> #### Cài\n>\n> #### Cài');
    expect(out).toContain('data-slug="cai"');
    expect(out).toContain('data-slug="cai-2"');
  });

  it('allows a choice inside a step', () => {
    const out = html('> [!STEPS] X\n>\n> #### Một\n>\n> > [!TABS] Y\n> >\n> > #### A\n> > a');
    expect(out).toMatch(/<lenote-steps[^]*<lenote-section[^]*<lenote-tabs/);
  });

  it('makes a link card', () => {
    const out = html(card);
    expect(out).toContain('<lenote-link href="https://a.dev/x_%281%29?a=1&amp;b=2" title="A [b] *c* | d" src="https://a.dev/og.png?w=1&amp;h=2" data-description="Mô tả &lt;b&gt; của trang">');
  });

  it('leaves other quotes, unfinished blocks and unsafe links alone', () => {
    expect(html('> [!NOTE]\n> x')).toContain('<blockquote>');
    expect(html('> [!TABS] chưa có mục')).toContain('<blockquote>');
    expect(html('> [!LINK]\n>\n> [x](javascript:alert(1))')).not.toContain('lenote-link');
    expect(html('<lenote-link href="https://x.dev"></lenote-link>')).not.toContain('lenote-link');
  });

  it.each([['tabs', TABS_TEMPLATE], ['steps', STEPS_TEMPLATE], ['card', card], ['ask', ASK_TEMPLATE], ['columns', COLUMNS_TEMPLATE], ['photos', PHOTOS], ['when', `${ASK_TEMPLATE}\n\n${whenTemplate(ASK_TEMPLATE)}`]])('survives the visual editor: %s', (_n, md) => {
    const once = mm.serialize(mm.parse(md));
    expect(html(once)).toBe(html(md));
    expect(mm.serialize(mm.parse(once))).toBe(once);
  });

  it('keeps a link card inside its step', () => {
    const at = STEPS_TEMPLATE.indexOf('\n>\n> #### Tên bước 2');
    const md = `${STEPS_TEMPLATE.slice(0, at)}\n>\n${quoted(card)}${STEPS_TEMPLATE.slice(at)}`;
    expect(inSections(md, at)).toBe(true);
    expect(html(md)).toMatch(/title="Tên bước 1"[^]*<lenote-link[^]*title="Tên bước 2"/);
    expect(html(mm.serialize(mm.parse(md)))).toBe(html(md));
    expect(inSections('> [!NOTE]\n> x', 12)).toBe(false);
    expect(inSections(`${STEPS_TEMPLATE}\n\nsau`, STEPS_TEMPLATE.length + 3)).toBe(false);
    expect(inSections('', 0)).toBe(false);
  });

  it('is shown unfolded inside Claude', () => {
    const out = renderMarkdown(STEPS_TEMPLATE);
    expect(out).toContain('1. Tên bước 1');
    expect(out).toContain('2. Tên bước 2');
    expect(renderMarkdown(TABS_TEMPLATE)).not.toContain('[!TABS]');
  });

  it('puts images side by side', () => {
    expect(PHOTOS).toMatch(/^> \[!COLUMNS\] 4\n> !\[a\]/);
    const out = html(PHOTOS);
    expect(out).toContain('<lenote-photos data-count="4"');
    expect(out.match(/&quot;src&quot;/g)).toHaveLength(4);
    expect(html(PHOTOS.replace('] 4', '] 2'))).toContain('data-count="2"');
    expect(html(PHOTOS.replace('] 4', ']').replace(/\n/g, '\n>\n'))).toContain('data-count="4"');
    expect(imagesBlock('COLUMNS', [{ name: 'a.png', url: '/a.png' }])).toBe('![a](/a.png)');
    expect(imagesBlock('CAROUSEL', [{ name: 'a.png', url: '/a.png' }])).toBe('> [!CAROUSEL]\n> ![a](/a.png)');
  });

  it('parts columns at the lines, or at the headings', () => {
    expect(html(COLUMNS_TEMPLATE).match(/<lenote-cell/g)).toHaveLength(2);
    const out = html('> [!COLUMNS]\n>\n> #### A\n> a\n>\n> #### B\n> b\n>\n> #### C\n> c');
    expect(out).toContain('<lenote-columns data-count="3">');
    expect(out).toContain('<h4>B</h4>');
    expect(html('> [!COLUMNS] 2\n>\n> một')).toContain('<blockquote>');
    expect(renderMarkdown(COLUMNS_TEMPLATE)).not.toMatch(/COLUMNS|<hr>/);
  });

  describe('questions for the reader', () => {
    const TWO = '> [!ASK] Về bạn\n>\n> #### Máy gì?\n>\n> - Mac\n> - Linux\n> - Windows\n>\n> #### Quen chưa?\n>\n> - Có, đã quen\n> - Mới';
    const attr = (out: string, name: string) => [...out.matchAll(new RegExp(`${name}="([^"]*)"`, 'g'))].map(m => JSON.parse(m[1].replace(/&quot;/g, '"')));
    const slugs = (condition: string) => attr(html(`${TWO}\n\n> [!WHEN] ${condition}\n>\n> x`), 'data-test')[0]
      .map((g: { slug: string }[]) => g.map(t => t.slug));

    it('reads one question from the title, or one per heading', () => {
      expect(attr(html(ASK_TEMPLATE), 'data-questions')[0]).toEqual([{ title: 'Bạn dùng máy gì?', key: 'mac|windows', options: [{ slug: 'mac', label: 'Mac' }, { slug: 'windows', label: 'Windows' }] }]);
      expect(attr(html(TWO), 'data-questions')[0].map((q: { title: string }) => q.title)).toEqual(['Máy gì?', 'Quen chưa?']);
      expect(html('> [!ASK] chưa có câu trả lời')).toContain('<blockquote>');
    });

    it('reads either, both, and an answer with a comma of its own', () => {
      expect(slugs('Mac')).toEqual([['mac']]);
      expect(slugs('mac, Linux')).toEqual([['mac', 'linux']]);
      expect(slugs('Mac, Linux + Mới')).toEqual([['mac', 'linux'], ['moi']]);
      expect(slugs('Có, đã quen')).toEqual([['co-da-quen']]);
      expect(slugs('Mac + Có, đã quen')).toEqual([['mac'], ['co-da-quen']]);
    });

    it('never hides text over a typo, and works above the question', () => {
      expect(slugs('Macc')).toEqual([]);
      expect(attr(html(`> [!WHEN] Mac\n>\n> x\n\n${TWO}`), 'data-test')[0]).toHaveLength(1);
    });

    it('keeps text right under the tag as content', () => {
      const out = html(`${TWO}\n\n> [!WHEN] Mac\n> Nội dung **đậm**`);
      expect(out).toContain('<lenote-when title="Mac"');
      expect(out).toContain('<p>Nội dung <strong>đậm</strong></p>');
    });

    it('offers the first answer of the article to a new part', () => {
      expect(whenTemplate(TWO.replace('Mac', 'Máy Mac'))).toContain('[!WHEN] Máy Mac');
      expect(whenTemplate('')).toContain('[!WHEN] Mac');
    });

    it('says who a part is for inside Claude', () => {
      const out = renderMarkdown(`${TWO}\n\n> [!WHEN] Mac\n>\n> x`);
      expect(out).toContain('Dành cho: Mac');
      expect(out).not.toContain('Máy gì?');
    });
  });
});
