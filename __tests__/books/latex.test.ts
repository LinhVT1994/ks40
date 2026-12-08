import { vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { describe, expect, it } from 'vitest';
import { checkLatex, compileLatex, latexAvailability, LatexError } from '@/features/books/server/latex';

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

  it('reports a TeX error with the author\'s line', async () => {
    await expect(compileLatex('Dòng một\n\\badcommand\n')).rejects.toMatchObject({ line: 2 });
  }, 180_000);
});
