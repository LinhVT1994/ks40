import 'server-only';

import { execFile } from 'child_process';
import { existsSync } from 'fs';
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import sharp from 'sharp';

/*
 * Chapters written in LaTeX, compiled for real: Tectonic (XeTeX with packages fetched on demand) makes a PDF,
 * Poppler cuts it into one picture per page and reads its text back. The reader turns those pages like any designed
 * chapter, so what the author (or their AI) wrote looks exactly as LaTeX sets it: formulas, tables, TikZ drawings.
 *
 * TeX can read and write files by itself, so the source is checked first (no file, shell or catcode commands) and the
 * compiler runs walled in: on Linux inside bubblewrap, on a Mac under sandbox-exec, with only its scratch folder and
 * package cache to touch, no shell escape and a time limit. A server without a wall refuses to compile.
 */

const run = promisify(execFile);

/** Page size: three by four, like every designed page (600 × 800 units). */
export const LATEX_PAGE = { widthMm: 150, heightMm: 200 } as const;
const MAX_SOURCE = 200_000;
const MAX_PAGES = 120;
const COMPILE_MS = 180_000;
const PAGE_PX = 1200;

const CLASS = String.raw`\NeedsTeXFormat{LaTeX2e}
\ProvidesClass{lenote}[2027/01/03 Lenote book page]
\LoadClass[11pt]{article}
\RequirePackage[paperwidth=${LATEX_PAGE.widthMm}mm,paperheight=${LATEX_PAGE.heightMm}mm,margin=14mm,top=16mm,bottom=16mm]{geometry}
\RequirePackage{fontspec}
\setmainfont{texgyrepagella}[Extension=.otf,UprightFont=*-regular,BoldFont=*-bold,ItalicFont=*-italic,BoldItalicFont=*-bolditalic]
\setsansfont{texgyreheros}[Extension=.otf,UprightFont=*-regular,BoldFont=*-bold,ItalicFont=*-italic,BoldItalicFont=*-bolditalic]
\RequirePackage{amsmath,amssymb}
\RequirePackage{unicode-math}
\setmathfont{texgyrepagella-math.otf}
\RequirePackage[table]{xcolor}
\RequirePackage{graphicx,booktabs,array,enumitem,tikz,tcolorbox}
\usetikzlibrary{positioning,arrows.meta,shapes.geometric,shapes.misc,calc,trees,fit,backgrounds}
\tcbuselibrary{skins,breakable}
\pagestyle{empty}
\setlength{\parindent}{0pt}
\setlength{\parskip}{0.55em}
\linespread{1.08}
`;

/**
 * Commands that read or write files, run programs, or rename what TeX sees (catcodes, \csname, ^^ escapes, @ and
 * expl3 names), which could rebuild any of the others. Packages may use them inside; the author's source may not.
 */
const FORBIDDEN: { re: RegExp; what: string }[] = [
  { re: /\^\^/, what: '^^ (mã ký tự)' },
  { re: /\\(input|include|includeonly|InputIfFileExists|IfFileExists|openin|openout|read|readline|write|immediate|closein|closeout|newwrite|newread)(?![a-zA-Z])/, what: 'lệnh đọc/ghi tệp' },
  { re: /\\(catcode|lccode|uccode|csname|endcsname|scantokens|everyeof|special|pdfliteral|directlua|luaexec|ShellEscape|write18)(?![a-zA-Z])/, what: 'lệnh hệ thống của TeX' },
  { re: /\\(makeatletter|ExplSyntaxOn|ProvidesExplPackage|ProvidesExplFile|ExplSyntaxOff)(?![a-zA-Z])/, what: 'lệnh nội bộ (@ hoặc expl3)' },
  { re: /\\[a-zA-Z]*@/, what: 'lệnh nội bộ có @' },
  { re: /\\(lstinputlisting|verbatiminput|VerbatimInput|inputminted|includepdf|import|subimport|includegraphics|includesvg|bibliography|addbibresource|CatchFileDef|CatchFileEdef|filecontents|loadgame)(?![a-zA-Z])/, what: 'lệnh đọc tệp ngoài' },
  { re: /\\usepackage\s*(\[[^\]]*\])?\s*\{[^}]*(\/|\.\.|catchfile|shellesc|bashful|pythontex|minted|filecontents|write18)[^}]*\}/, what: 'gói đọc tệp hoặc chạy lệnh' },
  { re: /\\documentclass\s*(\[[^\]]*\])?\s*\{[^}]*(\/|\.\.)[^}]*\}/, what: 'lớp tài liệu ngoài' },
];

export class LatexError extends Error {
  constructor(message: string, readonly line?: number, readonly log?: string) { super(message); }
}

/** Whether this server can compile LaTeX safely; why not, otherwise. */
export function latexAvailability(): { ok: true } | { ok: false; reason: string } {
  if (!which('tectonic')) return { ok: false, reason: 'Máy chủ chưa cài Tectonic.' };
  if (!which('pdftocairo') || !which('pdftotext')) return { ok: false, reason: 'Máy chủ chưa cài Poppler (pdftocairo, pdftotext).' };
  if (!wall() && process.env.LATEX_ALLOW_UNSANDBOXED !== '1') return { ok: false, reason: 'Máy chủ chưa có hộp cát để dịch LaTeX an toàn (cần bubblewrap trên Linux).' };
  return { ok: true };
}

const whichCache = new Map<string, string | null>();
function which(bin: string): string | null {
  if (whichCache.has(bin)) return whichCache.get(bin)!;
  const dirs = (process.env.PATH ?? '').split(':').concat(['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin']);
  const found = dirs.map(d => path.join(d, bin)).find(p => existsSync(p)) ?? null;
  whichCache.set(bin, found);
  return found;
}

/** The program that walls the compiler in on this machine. */
function wall(): 'bwrap' | 'sandbox-exec' | null {
  if (process.platform === 'linux' && which('bwrap')) return 'bwrap';
  if (process.platform === 'darwin' && which('sandbox-exec')) return 'sandbox-exec';
  return null;
}

/**
 * Where Tectonic keeps the packages it fetched: outside the home folder, which the wall shuts. The first compile on a
 * fresh cache downloads its packages (about a minute); after that a page takes about a second.
 */
async function cacheDir() {
  const dir = process.env.TECTONIC_CACHE_DIR || path.join(os.tmpdir(), 'lenote-tectonic');
  await mkdir(dir, { recursive: true });
  return realpath(dir);
}

/** The source checked: the first forbidden command, with its line, is refused. */
export function checkLatex(source: string): void {
  if (source.length > MAX_SOURCE) throw new LatexError(`Mã LaTeX dài tối đa ${MAX_SOURCE / 1000}k ký tự.`);
  // Comments may mention anything; only what TeX reads counts.
  const lines = source.split('\n').map(l => l.replace(/(^|[^\\])%.*$/, '$1'));
  for (const [i, line] of lines.entries()) {
    for (const f of FORBIDDEN) {
      const m = line.match(f.re);
      if (m) throw new LatexError(`Dòng ${i + 1}: không dùng được "${m[0]}" (${f.what}) — hệ thống chặn để giữ an toàn cho máy chủ.`, i + 1);
    }
  }
}

/** A whole document (with \documentclass) as is, or a body set on Lenote's page. */
function documentFor(source: string): { main: string; bodyOffset: number } {
  if (/\\documentclass/.test(source)) return { main: source, bodyOffset: 0 };
  const head = '\\documentclass{lenote}\n\\begin{document}\n';
  return { main: `${head}${source}\n\\end{document}\n`, bodyOffset: head.split('\n').length - 1 };
}

let running = 0;
const queue: (() => void)[] = [];
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= 2) await new Promise<void>(r => queue.push(r));
  running++;
  try { return await fn(); } finally { running--; queue.shift()?.(); }
}

export type CompiledLatex = { pages: Buffer[]; texts: string[]; text: string; width: number; height: number };

/** Compile LaTeX into page pictures (WebP) and their text. Throws LatexError with the first TeX error and its line. */
export async function compileLatex(source: string): Promise<CompiledLatex> {
  const ready = latexAvailability();
  if (!ready.ok) throw new LatexError(ready.reason);
  checkLatex(source);
  const { main, bodyOffset } = documentFor(source);

  return slot(async () => {
    const dir = await realpath(await mkdtemp(path.join(os.tmpdir(), 'lenote-tex-')));
    try {
      await writeFile(path.join(dir, 'lenote.cls'), CLASS);
      await writeFile(path.join(dir, 'main.tex'), main);
      try {
        await walled(dir, which('tectonic')!, ['-X', 'compile', '--untrusted', '--keep-logs', '--outdir', dir, path.join(dir, 'main.tex')]);
      } catch (err) {
        const log = await readFile(path.join(dir, 'main.log'), 'utf8').catch(() => (err as { stderr?: string }).stderr ?? '');
        throw texError(log, bodyOffset, (err as { killed?: boolean }).killed);
      }
      const pdf = path.join(dir, 'main.pdf');
      const info = await run(which('pdfinfo') ?? 'pdfinfo', [pdf]).then(r => r.stdout).catch(() => '');
      const count = Number(info.match(/Pages:\s+(\d+)/)?.[1] ?? 0);
      if (!count) throw new LatexError('Tài liệu không có trang nào.');
      if (count > MAX_PAGES) throw new LatexError(`Tài liệu có ${count} trang; tối đa ${MAX_PAGES} trang mỗi chương.`);
      const size = info.match(/Page size:\s+([\d.]+) x ([\d.]+)/);
      const [w, h] = size ? [Number(size[1]), Number(size[2])] : [3, 4];

      await run(which('pdftocairo')!, ['-png', '-scale-to-x', String(PAGE_PX), '-scale-to-y', '-1', pdf, path.join(dir, 'page')], { timeout: 60_000 });
      const files = (await readdir(dir)).filter(f => /^page-\d+\.png$/.test(f)).sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));
      const pages = await Promise.all(files.map(f => sharp(path.join(dir, f)).webp({ quality: 90 }).toBuffer()));
      const text = (await run(which('pdftotext')!, ['-enc', 'UTF-8', pdf, '-'], { maxBuffer: 20 * 1024 * 1024 })).stdout;
      const texts = text.normalize('NFKC').split('\f').slice(0, pages.length).map(t => t.replace(/[ \t]+\n/g, '\n').trim());
      return { pages, texts, text: texts.join('\n\n').trim(), width: w, height: h };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
}

/** Run the compiler where it can touch only its folder and the package cache. */
async function walled(dir: string, bin: string, args: string[]) {
  const cache = await cacheDir();
  const env = { PATH: '/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin', HOME: os.homedir(), TECTONIC_CACHE_DIR: cache, TMPDIR: dir, LANG: 'C.UTF-8' } as unknown as NodeJS.ProcessEnv;
  const opts = { cwd: dir, timeout: COMPILE_MS, maxBuffer: 10 * 1024 * 1024, env, encoding: 'utf8' as const };
  const kind = wall();
  if (kind === 'bwrap') {
    const ro: string[] = ['/usr', '/lib', '/lib64', '/bin', '/etc/ssl', '/etc/ca-certificates', '/etc/resolv.conf', '/etc/hosts', '/etc/nsswitch.conf']
      .filter(p => existsSync(p)).flatMap(p => ['--ro-bind', p, p] as string[]);
    return run(which('bwrap')!, [
      ...ro, '--bind', cache, cache, '--bind', dir, dir, '--dev', '/dev', '--proc', '/proc', '--tmpfs', '/tmp',
      '--unshare-all', '--share-net', '--die-with-parent', '--new-session', '--chdir', dir,
      bin, ...args,
    ], opts);
  }
  if (kind === 'sandbox-exec') {
    // Later rules win: everything allowed, then the home folder and writing shut, then the two folders it needs opened.
    const profile = `(version 1)(allow default)
(deny file-read* (subpath "${os.homedir()}"))
(deny file-write*)
(allow file-read* file-write* (subpath "${dir}") (subpath "${cache}"))
(allow file-write* (literal "/dev/null"))`;
    return run(which('sandbox-exec')!, ['-p', profile, bin, ...args], opts);
  }
  return run(bin, args, opts);
}

/** The first TeX error, its message and the author's line. */
function texError(log: string, bodyOffset: number, timedOut?: boolean): LatexError {
  if (timedOut) return new LatexError('Dịch quá lâu (quá 3 phút) nên đã dừng. Kiểm tra vòng lặp hoặc hình TikZ quá nặng.');
  const at = log.indexOf('\n! ');
  if (at < 0) return new LatexError('Không dịch được tài liệu.', undefined, log.slice(-1500));
  const block = log.slice(at + 1, at + 1200);
  const message = block.split('\n')[0].replace(/^!\s*/, '').replace(/on input line (\d+)/, (_, n) => `ở dòng ${Math.max(1, Number(n) - bodyOffset)}`);
  const lineNo = Number(block.match(/\nl\.(\d+)/)?.[1] ?? 0);
  const line = lineNo ? Math.max(1, lineNo - bodyOffset) : undefined;
  const near = block.match(/\nl\.\d+ (.*)/)?.[1]?.trim();
  return new LatexError(`${line ? `Dòng ${line}: ` : ''}${message}${near ? ` — gần "${near.slice(-60)}"` : ''}`, line, block.slice(0, 600));
}
