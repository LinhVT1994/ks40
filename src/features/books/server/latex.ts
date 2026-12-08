import 'server-only';

import { execFile } from 'child_process';
import { existsSync } from 'fs';
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import { createHash } from 'crypto';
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

/**
 * Lenote's look for LaTeX books, an editorial one: chapters open on a page in one soft colour with a hand-drawn
 * picture (\\trangchuong), headings in a light serif, a calm serif body with room between lines, small sans
 * subheadings, cream callouts, tables in a rounded frame with a sand header (\\bang), small page numbers.
 * Open fonts with Vietnamese (Source Serif, Source Sans). Authors may still set anything themselves.
 */
const THEME = String.raw`
\usetikzlibrary{decorations.pathmorphing}
\setmainfont{SourceSerifPro}[Extension=.otf,UprightFont=*-Regular,BoldFont=*-Semibold,ItalicFont=*-Regular,BoldItalicFont=*-Semibold,ItalicFeatures={FakeSlant=0.16},BoldItalicFeatures={FakeSlant=0.16}]
\setsansfont{SourceSansPro}[Extension=.otf,UprightFont=*-Regular,BoldFont=*-Semibold,ItalicFont=*-Regular,BoldItalicFont=*-Semibold,ItalicFeatures={FakeSlant=0.16},BoldItalicFeatures={FakeSlant=0.16}]
\newfontfamily\displayfont{SourceSerifPro-Light.otf}
\definecolor{lnink}{HTML}{1F1E1C}
\definecolor{lntext}{HTML}{2B2A27}
\definecolor{lnmuted}{HTML}{6F6B64}
\definecolor{lncream}{HTML}{F7F3EC}
\definecolor{lnsand}{HTML}{EDE6DA}
\definecolor{lnrule}{HTML}{D8D1C5}
\definecolor{lnclay}{HTML}{D7845F}
\definecolor{lnlilac}{HTML}{CDCBDD}
\definecolor{lnsage}{HTML}{BCD3CA}
\definecolor{lnperi}{HTML}{8C87C9}
\definecolor{lnpeach}{HTML}{EECBB6}
\definecolor{lnteal}{HTML}{6E9F8D}
\RequirePackage{titlesec,fancyhdr}
\geometry{margin=16mm,top=18mm,bottom=18mm}
\AtBeginDocument{\color{lntext}}
\fontsize{10.5}{15.5}\selectfont
\setlength{\parskip}{0.75em}
\renewcommand{\normalsize}{\fontsize{10.5}{15.5}\selectfont}
\fancypagestyle{lenote}{\fancyhf{}\renewcommand{\headrulewidth}{0pt}\fancyfoot[R]{\sffamily\fontsize{7}{8}\selectfont\color{lnmuted}\thepage}}
\pagestyle{lenote}
\titleformat{\section}{\displayfont\fontsize{22}{26}\selectfont\color{lnink}}{}{0pt}{}
\titlespacing*{\section}{0pt}{0.2em}{0.9em}
\titleformat{\subsection}{\sffamily\bfseries\fontsize{10.5}{13}\selectfont\color{lnink}}{}{0pt}{}
\titlespacing*{\subsection}{0pt}{1.1em}{0.15em}
\setlist[itemize]{label={\color{lnink}\textbullet}, leftmargin=4.5mm, itemsep=0.3em, topsep=0.1em}
\setlist[enumerate]{label={\arabic*.}, leftmargin=5mm, itemsep=0.3em, topsep=0.1em}
\renewcommand{\arraystretch}{1.35}
\arrayrulecolor{lnrule}
\setlength{\heavyrulewidth}{0.6pt}\setlength{\lightrulewidth}{0.4pt}
\tcbset{enhanced, arc=3mm, outer arc=3mm, boxrule=0.5pt, colback=lncream, colframe=lnrule, coltitle=lnink,
  left=4mm, right=4mm, top=2.5mm, bottom=2.5mm, fonttitle=\sffamily\bfseries\small,
  attach title to upper={\par\vspace{0.8mm}}, before skip=1em, after skip=1em}
% A table in a rounded frame with a sand header row: \bang{XXr}{Cột & Cột & Cột}{dòng \\ dòng \\}
% (X columns share the width; l, c, r keep their content's width.)
\RequirePackage{tabularx}
\newcommand{\bang}[3]{\begin{tcolorbox}[enhanced, arc=3mm, boxrule=0.5pt, colframe=lnrule, colback=white, left=0mm, right=0mm, top=0mm, bottom=0mm, boxsep=0mm, before skip=1em, after skip=1em]%
  \sffamily\small\setlength{\tabcolsep}{3mm}\renewcommand{\arraystretch}{1.5}%
  \begin{tabularx}{\linewidth}{#1}\rowcolor{lnsand}#2\\ #3\end{tabularx}\end{tcolorbox}}
% A chapter's opening page, all in one colour: \trangchuong{lnclay}{Chương 1}{Tên chương}{\hinhxucxac}
\newcommand{\trangchuong}[4]{%
  \clearpage\pagecolor{#1}\thispagestyle{empty}%
  \vspace*{6mm}\begin{center}\begin{tikzpicture}[scale=1]#4\end{tikzpicture}\end{center}%
  \vfill
  {\sffamily\fontsize{8.5}{10}\selectfont\color{lnink}\MakeUppercase{#2}\par}\vspace{3mm}%
  {\displayfont\fontsize{30}{34}\selectfont\color{lnink}#3\par}\vspace{2mm}%
  \clearpage\pagecolor{white}}
% ── Hand-drawn pictures: thick ink on a cream blob ──
\tikzset{
  ink/.style={line width=2.4pt, line cap=round, line join=round, draw=lnink,
    decorate, decoration={random steps, segment length=6pt, amplitude=0.45pt}},
  inkfill/.style={fill=lncream, draw=none},
}
\newcommand{\blob}[3]{\fill[lncream] plot[smooth cycle, tension=0.8] coordinates {(#1-#3,#2-0.85*#3) (#1+0.1,#2-#3) (#1+#3,#2-0.8*#3) (#1+1.05*#3,#2+0.1) (#1+0.9*#3,#2+0.9*#3) (#1-0.1,#2+1.02*#3) (#1-0.95*#3,#2+0.8*#3) (#1-1.05*#3,#2)};}
\newcommand{\hinhxucxac}{%
  \blob{0}{0}{2.6}
  \begin{scope}[rotate=-12]
    \filldraw[ink, fill=white] (-2.2,-1.2) rectangle (-0.2,0.8);
    \foreach \p in {(-1.7,0.3),(-1.2,-0.2),(-0.7,-0.7)} \fill[lnink] \p circle (0.17);
  \end{scope}
  \begin{scope}[rotate=14, shift={(1.3,0.4)}]
    \filldraw[ink, fill=white] (-0.9,-1) rectangle (1.1,1);
    \foreach \p in {(-0.4,0.5),(0.6,0.5),(-0.4,-0.5),(0.6,-0.5),(0.1,0)} \fill[lnink] \p circle (0.17);
  \end{scope}}
\newcommand{\hinhcay}{%
  \blob{0}{0}{2.6}
  \draw[ink] (0,1.6) -- (-1.4,0.1) (0,1.6) -- (1.4,0.1) (-1.4,0.1) -- (-2,-1.4) (-1.4,0.1) -- (-0.7,-1.4) (1.4,0.1) -- (0.7,-1.4) (1.4,0.1) -- (2,-1.4);
  \foreach \p in {(0,1.6),(-1.4,0.1),(1.4,0.1)} \filldraw[ink, fill=white] \p circle (0.38);
  \foreach \p in {(-2,-1.5),(-0.7,-1.5),(0.7,-1.5)} \filldraw[ink, fill=white] \p circle (0.3);
  \filldraw[ink, fill=lnink] (2,-1.5) circle (0.3);}
\newcommand{\hinhbieudo}{%
  \blob{0}{0}{2.6}
  \draw[ink] (-2,-1.6) -- (2.1,-1.6);
  \foreach \x/\h in {-1.5/0.5, -0.7/1.4, 0.1/2.2, 0.9/1.4, 1.7/0.5} \filldraw[ink, fill=white] (\x-0.3,-1.6) rectangle (\x+0.3,-1.6+\h);
  \draw[ink] (-1.5,-0.7) .. controls (-0.6,1.6) and (0.8,1.6) .. (1.7,-0.7);}
\newcommand{\hinhsach}{%
  \blob{0}{0}{2.6}
  \filldraw[ink, fill=white] (0,-1.2) -- (-2.1,-0.9) -- (-2.1,1.5) -- (0,1.2) -- cycle;
  \filldraw[ink, fill=white] (0,-1.2) -- (2.1,-0.9) -- (2.1,1.5) -- (0,1.2) -- cycle;
  \draw[ink] (-1.7,0.8) -- (-0.4,0.6) (-1.7,0.3) -- (-0.4,0.1) (0.4,0.6) -- (1.7,0.8) (0.4,0.1) -- (1.7,0.3);}
% \chuong{Chương 1}{Tên}{câu dẫn}: a quieter opening on a white page.
\newcommand{\chuong}[3]{{\sffamily\fontsize{8.5}{10}\selectfont\color{lnmuted}\MakeUppercase{#1}\par}\vspace{2mm}{\displayfont\fontsize{26}{30}\selectfont\color{lnink}#2\par}\vspace{2mm}{\itshape\color{lnmuted}#3\par}\vspace{6mm}}
`;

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

/** Compile `main` in a walled scratch folder and hand the PDF to `read` before the folder goes. */
async function withPdf<T>(files: Record<string, string>, bodyOffset: number, read: (pdf: string, dir: string, info: string) => Promise<T>): Promise<T> {
  return slot(async () => {
    const dir = await realpath(await mkdtemp(path.join(os.tmpdir(), 'lenote-tex-')));
    try {
      for (const [name, body] of Object.entries(files)) await writeFile(path.join(dir, name), body);
      try {
        await walled(dir, which('tectonic')!, ['-X', 'compile', '--untrusted', '--keep-logs', '--outdir', dir, path.join(dir, 'main.tex')]);
      } catch (err) {
        const log = await readFile(path.join(dir, 'main.log'), 'utf8').catch(() => (err as { stderr?: string }).stderr ?? '');
        throw texError(log, bodyOffset, (err as { killed?: boolean }).killed);
      }
      const pdf = path.join(dir, 'main.pdf');
      const info = await run(which('pdfinfo') ?? 'pdfinfo', [pdf]).then(r => r.stdout).catch(() => '');
      return await read(pdf, dir, info);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
}

export type CompiledLatex = { pages: Buffer[]; texts: string[]; text: string; width: number; height: number };

/** Compile LaTeX into page pictures (WebP) and their text. Throws LatexError with the first TeX error and its line. */
export async function compileLatex(source: string): Promise<CompiledLatex> {
  const ready = latexAvailability();
  if (!ready.ok) throw new LatexError(ready.reason);
  checkLatex(source);
  const { main, bodyOffset } = documentFor(source);

  return withPdf({ 'lenote.cls': CLASS + PICTURE_STYLE + THEME, 'main.tex': main }, bodyOffset, async (pdf, dir, info) => {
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

/*
 * Pictures inside a designed page: a TikZ drawing (or any LaTeX that is not a lone formula) compiled on its own,
 * cropped to what it draws, as an SVG that stays sharp at any zoom. Ready-made styles in Lenote's colours keep the
 * drawings in step with the boxes and arrows drawn in the studio.
 */
const PICTURE_STYLE = String.raw`\definecolor{lnink}{HTML}{1D1D1F}
\definecolor{lnline}{HTML}{2B2D42}
\definecolor{lnblue}{HTML}{3A86FF}
\definecolor{lnbluebg}{HTML}{EEF4FF}
\definecolor{lngreen}{HTML}{10B981}
\definecolor{lngreenbg}{HTML}{E8FBF3}
\definecolor{lnyellow}{HTML}{E0A800}
\definecolor{lnyellowbg}{HTML}{FFF1C7}
\definecolor{lnviolet}{HTML}{8B5CF6}
\definecolor{lnvioletbg}{HTML}{F1ECFF}
\definecolor{lnred}{HTML}{F43F5E}
\definecolor{lnredbg}{HTML}{FFE9EE}
\tikzset{
  every picture/.style={line width=0.8pt, >={Stealth[length=2.6mm]}, color=lnline, text=lnink, font=\small},
  buoc/.style={draw=lnblue, fill=lnbluebg, rounded corners=4pt, minimum height=9mm, minimum width=22mm, align=center, inner xsep=6pt},
  cauhoi/.style={diamond, draw=lnyellow, fill=lnyellowbg, aspect=2.2, inner sep=1.5pt, align=center},
  ketqua/.style={draw=lngreen, fill=lngreenbg, rounded corners=4pt, minimum height=9mm, minimum width=20mm, align=center},
  ghichu/.style={draw=lnviolet, fill=lnvioletbg, rounded corners=4pt, align=center, inner sep=5pt},
  canhbao/.style={draw=lnred, fill=lnredbg, rounded corners=4pt, align=center, inner sep=5pt},
  nhan/.style={fill=white, inner sep=1.5pt, font=\footnotesize},
  noi/.style={->, draw=lnline},
}`;

const PICTURE_HEAD = String.raw`\documentclass[border=2pt]{standalone}
\usepackage{fontspec}
\setmainfont{texgyreheros}[Extension=.otf,UprightFont=*-regular,BoldFont=*-bold,ItalicFont=*-italic,BoldItalicFont=*-bolditalic]
\usepackage{amsmath,amssymb}
\usepackage{unicode-math}
\setmathfont{texgyrepagella-math.otf}
\usepackage[table]{xcolor}
\usepackage{tikz,booktabs,array}
\usetikzlibrary{positioning,arrows.meta,shapes.geometric,shapes.misc,calc,trees,fit,backgrounds,matrix,decorations.pathreplacing}
${PICTURE_STYLE}
\begin{document}
`;

/** Bumped when the picture class changes, so stored pictures are made again. */
const PICTURE_VERSION = 1;

/** The key a picture is stored under: the same source makes the same picture. */
export function pictureKey(tex: string): string {
  return createHash('sha256').update(`${PICTURE_VERSION}\n${tex}`).digest('hex').slice(0, 16);
}

/** A LaTeX picture as SVG, cropped to what it draws, with its size in points. */
export async function compileLatexPicture(tex: string): Promise<{ svg: Buffer; width: number; height: number }> {
  const ready = latexAvailability();
  if (!ready.ok) throw new LatexError(ready.reason);
  if (tex.length > 30_000) throw new LatexError('Một hình LaTeX dài tối đa 30k ký tự.');
  checkLatex(tex);
  if (/\\documentclass/.test(tex)) throw new LatexError('Hình LaTeX chỉ gồm phần vẽ (ví dụ \\begin{tikzpicture}…), không có \\documentclass.');
  const main = `${PICTURE_HEAD}${tex}\n\\end{document}\n`;
  return withPdf({ 'main.tex': main }, PICTURE_HEAD.split('\n').length - 1, async (pdf, dir, info) => {
    const size = info.match(/Page size:\s+([\d.]+) x ([\d.]+)/);
    if (Number(info.match(/Pages:\s+(\d+)/)?.[1] ?? 1) > 1) throw new LatexError('Hình LaTeX chỉ được một trang.');
    const out = path.join(dir, 'pic.svg');
    await run(which('pdftocairo')!, ['-svg', '-f', '1', '-l', '1', pdf, out], { timeout: 30_000 });
    const svg = await readFile(out);
    return { svg, width: size ? Number(size[1]) : 100, height: size ? Number(size[2]) : 100 };
  });
}
