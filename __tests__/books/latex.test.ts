import { vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { describe, expect, it } from 'vitest';
import { checkLatex, compileLatex, compileLatexPicture, latexAvailability, LatexError, pictureKey } from '@/features/books/server/latex';
import { designText, isLatexPicture, parseDesign } from '@/features/books/design/types';

describe('checkLatex', () => {
  it('lets ordinary LaTeX through', () => {
    expect(() => checkLatex('\\section{Mở đầu}\nCông thức $\\sum_{k=1}^n k$.\n\\begin{tikzpicture}\\draw (0,0) -- (1,1);\\end{tikzpicture}')).not.toThrow();
  });

  it.each([
    ['\\input{/etc/hosts}', 'đọc/ghi tệp'],
    ['\\immediate\\write18{ls}', 'đọc/ghi tệp'],
    ['\\csname input\\endcsname', 'hệ thống'],
    ['\\inp^^75t{x}', '^^'],
    ['\\catcode`\\@=11', 'hệ thống'],
    ['\\makeatletter', 'nội bộ'],
    ['\\@@input /etc/hosts', 'nội bộ'],
    ['\\lstinputlisting{/etc/passwd}', 'tệp ngoài'],
    ['\\usepackage{catchfile}', 'gói'],
    ['\\documentclass{../../x}', 'lớp'],
  ])('refuses %s, saying which line', (src, what) => {
    let err: unknown;
    try { checkLatex(`Dòng đầu\n${src}`); } catch (e) { err = e; }
    expect(err).toBeInstanceOf(LatexError);
    expect((err as LatexError).line).toBe(2);
    expect((err as LatexError).message).toContain(what);
  });

  it('ignores what sits in a comment', () => {
    expect(() => checkLatex('% \\input{/etc/hosts} chỉ là ghi chú\nChữ thường. 50\\% giảm giá')).not.toThrow();
  });
});

// Compiles for real where Tectonic and a sandbox are installed (a dev Mac with them, the server); skipped elsewhere.
describe.runIf(latexAvailability().ok)('compileLatex', () => {
  it('sets a body on Lenote\'s page and returns one picture per page with its text', async () => {
    const out = await compileLatex('\\section*{Thử}\nTiếng Việt: ắ ằ ẳ ẵ ặ.\n\\newpage\nTrang hai $E=mc^2$.');
    expect(out.pages).toHaveLength(2);
    expect(out.texts[0]).toContain('Tiếng Việt');
    expect(out.texts[1]).toContain('Trang hai');
    expect(out.width / out.height).toBeCloseTo(0.75, 2);
  }, 180_000);

  it('gives LaTeX books the same TikZ styles as the studio', async () => {
    const out = await compileLatex('\\begin{tikzpicture}\\node[cauhoi] (a) {Đúng?}; \\node[ketqua, right=of a] (b) {Có}; \\draw[noi] (a) -- (b);\\end{tikzpicture}');
    expect(out.pages).toHaveLength(1);
    expect(out.texts[0]).toContain('Đúng?');
  }, 180_000);

  it('numbers a chapter where it sits in its book, with its contents on the opening page', async () => {
    const src = '\\trangchuong[Câu dẫn.]{lnlilac}{Chương 2}{Tên chương}{\\hinhcay}\n\\section{Mục đầu}\n\\begin{dinhnghia}[Một định nghĩa]\nNội dung.\n\\end{dinhnghia}\n\\bang[Một bảng.]{Xr}{A & B}{1 & 2 \\\\}';
    const out = await compileLatex(src, { chapter: 2, firstPage: 5, book: 'Sách {thử} & 100%' });
    expect(out.pages).toHaveLength(2);
    expect(out.texts[0]).toMatch(/2\.1\s+Mục đầu\s+6/);
    expect(out.texts[0]).toContain('SÁCH THỬ & 100');
    expect(out.texts[1]).toContain('Định nghĩa 2.1'.toUpperCase());
    expect(out.texts[1]).toContain('Bảng 2.1');
    expect(out.texts[1]).toMatch(/\b6\s*$/);
  }, 180_000);

  it('reports a TeX error with the author\'s line', async () => {
    await expect(compileLatex('Dòng một\n\\badcommand\n')).rejects.toMatchObject({ line: 2 });
  }, 180_000);
});

describe('LaTeX on a page', () => {
  it('tells drawings from formulas', () => {
    expect(isLatexPicture('\\frac{a}{b} + \\sum_k k')).toBe(false);
    expect(isLatexPicture('\\begin{aligned} x &= 1 \\end{aligned}')).toBe(false);
    expect(isLatexPicture('\\begin{tikzpicture}\\draw (0,0) -- (1,1);\\end{tikzpicture}')).toBe(true);
    expect(isLatexPicture('\\begin{tabular}{ll} a & b \\end{tabular}')).toBe(true);
  });

  it('keeps a math element, its picture and key; drops a bad key or link', () => {
    const d = parseDesign({ pages: [{ elements: [
      { type: 'math', id: 'm1', x: 10, y: 10, w: 300, h: 80, tex: 'E = mc^2', size: 30, alt: 'năng lượng' },
      { type: 'math', id: 'm2', x: 10, y: 100, w: 300, h: 200, tex: '\\begin{tikzpicture}\\end{tikzpicture}', src: '/uploads/images/a.svg', key: '0123456789abcdef' },
      { type: 'math', id: 'm3', x: 0, y: 0, w: 1, h: 1, tex: '\\tikz x;', src: 'javascript:alert(1)', key: 'nothex' },
      { type: 'math', id: 'm4', x: 0, y: 0, w: 1, h: 1, tex: '   ' },
    ] }] })!;
    const [m1, m2, m3] = d.pages[0].elements;
    expect(d.pages[0].elements).toHaveLength(3);
    expect(m1).toMatchObject({ type: 'math', tex: 'E = mc^2', size: 30 });
    expect(m2).toMatchObject({ src: '/uploads/images/a.svg', key: '0123456789abcdef' });
    expect(m3).not.toHaveProperty('src');
    expect(m3).not.toHaveProperty('key');
    expect(designText(d)).toContain('năng lượng');
  });

  it('gives the same source the same key', () => {
    expect(pictureKey('a')).toBe(pictureKey('a'));
    expect(pictureKey('a')).not.toBe(pictureKey('b'));
    expect(pictureKey('a')).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe.runIf(latexAvailability().ok)('compileLatexPicture', () => {
  it('makes an SVG cropped to the drawing, in Lenote\'s styles', async () => {
    const out = await compileLatexPicture('\\begin{tikzpicture}\\node[cauhoi] (a) {Đúng?}; \\node[ketqua, right=of a] (b) {Có}; \\draw[noi] (a) -- (b);\\end{tikzpicture}');
    expect(out.svg.toString('utf8')).toMatch(/^<\?xml[\s\S]*<svg/);
    expect(out.svg.toString('utf8')).not.toMatch(/<script/i);
    expect(out.width).toBeGreaterThan(out.height);
  }, 180_000);

  it('refuses a whole document and file commands', async () => {
    await expect(compileLatexPicture('\\documentclass{article}')).rejects.toBeInstanceOf(LatexError);
    await expect(compileLatexPicture('\\input{/etc/hosts}')).rejects.toBeInstanceOf(LatexError);
  });
});
