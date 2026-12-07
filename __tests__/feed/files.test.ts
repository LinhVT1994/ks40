import { describe, expect, it } from 'vitest';
import { FILE_LIMITS, attachmentHeader, cleanFileName, fileProblem, formatBytes, mimeOf } from '@/features/community/lib/files';

describe('group files: what may be uploaded', () => {
  it('takes drawings, documents and archives', () => {
    for (const n of ['Bản vẽ móng.dwg', 'TCVN 5574.pdf', 'khoi-luong.xlsx', 'model.rvt', 'goi.zip', 'ghi chu']) expect(fileProblem(n, 1000)).toBeNull();
  });

  it('refuses programs and pages, however they are named', () => {
    for (const n of ['setup.exe', 'a.pdf.exe', 'a.exe.pdf', 'trang.html', 'logo.svg', 'run.SH', 'x.ps1']) expect(fileProblem(n, 1000)).toMatch(/Không nhận/);
  });

  it('refuses empty and too big files', () => {
    expect(fileProblem('a.pdf', 0)).toMatch(/trống/);
    expect(fileProblem('a.pdf', FILE_LIMITS.maxBytes + 1)).toMatch(/tối đa 50 MB/);
    expect(fileProblem('a.pdf', FILE_LIMITS.maxBytes)).toBeNull();
  });
});

describe('group files: names and downloads', () => {
  it('keeps only the name, without folders or odd characters', () => {
    expect(cleanFileName('../../etc/passwd')).toBe('passwd');
    expect(cleanFileName('C:\\Users\\a\\Bản vẽ "A".dwg')).toBe('Bản vẽ A.dwg');
    expect(cleanFileName('...hidden')).toBe('hidden');
    expect(cleanFileName('   ')).toBe('tep');
  });

  it('shortens a long name but keeps its extension', () => {
    const n = cleanFileName(`${'a'.repeat(400)}.pdf`);
    expect(n.length).toBeLessThanOrEqual(FILE_LIMITS.name);
    expect(n.endsWith('.pdf')).toBe(true);
  });

  it('serves known types by name, the rest as bytes', () => {
    expect(mimeOf('a.PDF')).toBe('application/pdf');
    expect(mimeOf('a.xyz')).toBe('application/octet-stream');
  });

  it('names the download in ASCII and in UTF-8', () => {
    expect(attachmentHeader('Bản vẽ "đường".pdf')).toBe(`attachment; filename="Ban ve _duong_.pdf"; filename*=UTF-8''${encodeURIComponent('Bản vẽ "đường".pdf')}`);
  });

  it('writes sizes for people', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(50 * 1024 * 1024)).toBe('50 MB');
  });
});
