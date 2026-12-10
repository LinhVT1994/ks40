import { describe, expect, it } from 'vitest';
import { cleanRich, isRich, toEditorHtml } from '@/features/notes/rich';
import { plainText } from '@/features/notes/lib';

describe('formatted note text', () => {
  it('keeps plain notes plain', () => {
    expect(isRich('a < b & c')).toBe(false);
    expect(cleanRich('a < b & c')).toBe('a < b & c');
    expect(toEditorHtml('a < b\nc')).toBe('a &lt; b<br>c');
  });

  it('drops every other tag, on the way in and out', () => {
    const bad = '<b>ok</b><img src=x onerror=alert(1)><script>alert(1)</script><span data-s="l" onclick="x">s</span><a href="javascript:x">l</a>';
    const clean = cleanRich(bad);
    expect(clean).toBe('<b>ok</b>alert(1)s</span>l');
    expect(clean).not.toMatch(/<(img|script|a)\b|onerror|onclick|javascript/);
    expect(cleanRich('<b>x</b> <script')).toBe('<b>x</b> &lt;script');
  });

  it('shows formatted notes as plain text elsewhere', () => {
    expect(plainText('Học <span data-s="l">kan</span>ji &amp; <mark data-c="pink">đọc</mark> &lt;3')).toBe('Học kanji & đọc <3');
  });
});
