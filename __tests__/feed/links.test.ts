import { describe, expect, it } from 'vitest';
import { firstLenoteLink, lenoteLink, lenotePath } from '@/features/community/lib/links';

describe('Lenote links in a post', () => {
  it('reads an article link from a local, dev or live URL, or a path', () => {
    for (const u of ['http://localhost:3000/article/ky-nang-doc-ban-ve', 'https://lenote.dev/article/ky-nang-doc-ban-ve', 'https://dev.lenote.dev/article/ky-nang-doc-ban-ve/', '/article/ky-nang-doc-ban-ve?x=1#a']) {
      expect(lenoteLink(u)).toEqual({ kind: 'article', key: 'ky-nang-doc-ban-ve', path: '/article/ky-nang-doc-ban-ve' });
    }
  });
  it('knows terms, prompts, products and community posts', () => {
    expect(lenoteLink('https://lenote.dev/glossary/bim')?.kind).toBe('glossary');
    expect(lenoteLink('https://lenote.dev/tools/prompts/review-code')?.kind).toBe('prompt');
    expect(lenoteLink('https://lenote.dev/shop/revit-mcp')?.kind).toBe('product');
    expect(lenoteLink('https://lenote.dev/community/post/cmxcv5861000912pd37i003lc')).toMatchObject({ kind: 'post', key: 'cmxcv5861000912pd37i003lc' });
  });
  it('leaves other sites and other pages alone', () => {
    expect(lenoteLink('https://evil.dev/article/x')).toBeNull();
    expect(lenoteLink('https://lenote.dev.evil.com/article/x')).toBeNull();
    expect(lenoteLink('https://lenote.dev/topics')).toBeNull();
    expect(lenotePath('javascript:alert(1)')).toBeNull();
    expect(lenotePath('//evil.dev/article/x')).toBeNull();
  });
  it('finds the first one in a post, bare or in Markdown, without trailing punctuation', () => {
    expect(firstLenoteLink('Xem https://google.com rồi đọc http://localhost:3000/article/ban-ve-ket-cau.')?.key).toBe('ban-ve-ket-cau');
    expect(firstLenoteLink('Đọc [bài này](https://lenote.dev/glossary/bim) nhé')?.kind).toBe('glossary');
    expect(firstLenoteLink('không có link')).toBeNull();
  });
});
