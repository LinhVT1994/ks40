import 'server-only';

import { execFile } from 'child_process';
import { existsSync } from 'fs';
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import { createHash } from 'crypto';
import { promisify } from 'util';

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
 * Lenote's look for LaTeX books, set like a printed textbook: Libertinus Serif and Math for the text, Inter for labels,
 * light serif headings numbered by chapter (2.1), a footer with the chapter and a page number that runs on through the
 * book, chapters opening on a page in one soft colour with a line picture, a lead and the chapter's contents
 * (\\trangchuong), numbered boxes (dinhnghia, dinhly, vidu, baitap; ghinho, chuy, loigiai), numbered figures (hinh)
 * and tables (\\bang). Every font is in Tectonic's bundle and has Vietnamese. Authors may still set anything themselves.
 */
const THEME = String.raw`
\RequirePackage{titlesec,titletoc,fancyhdr,tabularx,microtype}
\setmainfont{LibertinusSerif}[Extension=.otf,UprightFont=*-Regular,BoldFont=*-Semibold,ItalicFont=*-Italic,BoldItalicFont=*-SemiboldItalic]
\setsansfont{Inter}[Extension=.otf,UprightFont=*-Regular,BoldFont=*-SemiBold,ItalicFont=*-Italic,BoldItalicFont=*-SemiBoldItalic,Scale=0.9]
\setmathfont{LibertinusMath-Regular.otf}
\newfontfamily\displayfont{SourceSerifPro-Light.otf}
\definecolor{lnink}{HTML}{1F1E1C}
\definecolor{lntext}{HTML}{2B2A27}
\definecolor{lnmuted}{HTML}{75716A}
\definecolor{lncream}{HTML}{F6F2EA}
\definecolor{lnsand}{HTML}{EDE6DA}
\definecolor{lnrule}{HTML}{DAD3C7}
\definecolor{lnclay}{HTML}{D7845F}
\definecolor{lnlilac}{HTML}{CDCBDD}
\definecolor{lnsage}{HTML}{BCD3CA}
\definecolor{lnperi}{HTML}{8C87C9}
\definecolor{lnpeach}{HTML}{EECBB6}
\definecolor{lnteal}{HTML}{6E9F8D}
\colorlet{lnaccent}{lnclay!70!black}
\geometry{left=17mm,right=17mm,top=17mm,bottom=21mm,footskip=10mm}
\AtBeginDocument{\color{lntext}}
\renewcommand{\normalsize}{\fontsize{10.5}{15.2}\selectfont}\normalsize
\setlength{\parskip}{0.6em}
\emergencystretch=1.5em \widowpenalty=10000 \clubpenalty=10000 \raggedbottom
% The book around a chapter, set by Lenote when it compiles: chapter number, first page, book title.
\newcounter{chuongso}\setcounter{chuongso}{1}
\def\lenote@book{}\def\lenote@chapter{}
\newcommand{\lenotesetup}[3]{\setcounter{chuongso}{#1}\setcounter{page}{#2}\def\lenote@book{#3}}
\fancypagestyle{lenote}{\fancyhf{}\renewcommand{\headrulewidth}{0pt}%
  \fancyfoot[L]{\sffamily\fontsize{7}{9}\selectfont\color{lnmuted}{\def\\{ }\ifx\lenote@chapter\empty\lenote@book\else\lenote@chapter\fi}}%
  \fancyfoot[R]{\sffamily\fontsize{7.5}{9}\selectfont\color{lnink}\thepage}}
\pagestyle{lenote}
% Headings: numbered sections (2.1) in a light serif, sans subheadings.
\setcounter{secnumdepth}{1}\setcounter{tocdepth}{1}
\renewcommand{\thesection}{\arabic{chuongso}.\arabic{section}}
\titleformat{\section}{\displayfont\fontsize{20}{24}\selectfont\color{lnink}}{{\color{lnaccent}\thesection}}{0.55em}{}
\titleformat{name=\section,numberless}{\displayfont\fontsize{20}{24}\selectfont\color{lnink}}{}{0pt}{}
\titlespacing*{\section}{0pt}{1.4em}{0.7em}
\titleformat{\subsection}{\sffamily\bfseries\fontsize{10}{13}\selectfont\color{lnink}}{}{0pt}{}
\titlespacing*{\subsection}{0pt}{1.1em}{0.1em}
\titlecontents{section}[8mm]{\addvspace{1.4mm}}{\contentslabel[\color{lnink}\thecontentslabel]{8mm}}{}{\hfill\contentspage}
\setlist[itemize]{label={\color{lnaccent}\raisebox{0.2ex}{\scalebox{0.7}{$\blacksquare$}}}, leftmargin=5mm, itemsep=0.25em, topsep=0.1em}
\setlist[enumerate]{label={\sffamily\bfseries\color{lnaccent}\arabic*}, leftmargin=6mm, itemsep=0.25em, topsep=0.1em}
\renewcommand{\arraystretch}{1.35}
\arrayrulecolor{lnrule}
\setlength{\heavyrulewidth}{0.6pt}\setlength{\lightrulewidth}{0.4pt}
% Boxes
\newcommand{\lenote@kicker}[1]{{\sffamily\bfseries\fontsize{7}{9}\selectfont\color{lnaccent}\MakeUppercase{#1}}}
\tcbset{enhanced, arc=2.5mm, outer arc=2.5mm, boxrule=0pt, colback=lncream, colframe=lncream, coltitle=lnink,
  left=4.5mm, right=4.5mm, top=3mm, bottom=3mm, fonttitle=\sffamily\bfseries\small,
  attach title to upper={\par\vspace{0.6mm}}, before skip=1.1em, after skip=1.1em,
  lnframed/.style={colback=white, colframe=lnrule, boxrule=0.5pt},
  lnrail/.style={frame hidden, interior hidden, boxrule=0pt, left=5mm, right=0mm, top=0.5mm, bottom=0.5mm, arc=0mm, outer arc=0mm,
    borderline west={1.2pt}{0pt}{lnaccent}}}
\newcounter{lnthm}\newcounter{lnex}\newcounter{lnfig}\newcounter{lntab}
\newcommand{\lenote@num}[1]{\arabic{chuongso}.\arabic{#1}}
\newcommand{\lenote@head}[2]{\lenote@kicker{#1}\if\relax\detokenize{#2}\relax\else\par\vspace{0.4mm}{\sffamily\bfseries\fontsize{10}{13}\selectfont\color{lnink}#2}\fi\par\vspace{0.8mm}}
\NewDocumentEnvironment{dinhnghia}{O{}}{\refstepcounter{lnthm}\begin{tcolorbox}[lnframed]\lenote@head{Định nghĩa \lenote@num{lnthm}}{#1}}{\end{tcolorbox}}
\NewDocumentEnvironment{dinhly}{O{}}{\refstepcounter{lnthm}\begin{tcolorbox}\lenote@head{Định lý \lenote@num{lnthm}}{#1}}{\end{tcolorbox}}
\NewDocumentEnvironment{vidu}{O{}}{\refstepcounter{lnex}\begin{tcolorbox}[lnrail]\lenote@head{Ví dụ \lenote@num{lnex}}{#1}}{\end{tcolorbox}}
\NewDocumentEnvironment{baitap}{O{}}{\refstepcounter{lnex}\begin{tcolorbox}[lnframed]\lenote@head{Bài tập \lenote@num{lnex}}{#1}}{\end{tcolorbox}}
\NewDocumentEnvironment{ghinho}{O{}}{\begin{tcolorbox}\lenote@head{Ghi nhớ}{#1}}{\end{tcolorbox}}
\NewDocumentEnvironment{chuy}{O{}}{\begin{tcolorbox}[colback=lnpeach!40, colframe=lnpeach!40]\lenote@head{Chú ý}{#1}}{\end{tcolorbox}}
\NewDocumentEnvironment{loigiai}{}{\par\vspace{0.3em}{\sffamily\bfseries\small\color{lnink}Lời giải.}\ }{\par}
% Figures and tables with numbered captions.
\NewDocumentEnvironment{hinh}{O{}}{\par\addvspace{0.8em}\noindent\begin{minipage}{\linewidth}\centering}{\if\relax\detokenize{#1}\relax\else\refstepcounter{lnfig}\par\vspace{2mm}%
  {\centering\sffamily\fontsize{8}{11}\selectfont\color{lnmuted}{\bfseries\color{lnink}Hình \lenote@num{lnfig}}\quad #1\par}\fi\end{minipage}\par\addvspace{0.8em}}
\newcommand{\bang}[4][]{\par\addvspace{0.8em}\noindent\begin{minipage}{\linewidth}\if\relax\detokenize{#1}\relax\else\refstepcounter{lntab}%
  {\sffamily\fontsize{8}{11}\selectfont\color{lnmuted}{\bfseries\color{lnink}Bảng \lenote@num{lntab}}\quad #1\par}\vspace{1.5mm}\fi
  \begin{tcolorbox}[lnframed, left=0mm, right=0mm, top=0mm, bottom=0mm, boxsep=0mm, before skip=0pt, after skip=0pt]%
  \sffamily\fontsize{9}{12}\selectfont\setlength{\tabcolsep}{3mm}\renewcommand{\arraystretch}{1.55}%
  \begin{tabularx}{\linewidth}{#2}\rowcolor{lnsand}#3\\ #4\end{tabularx}\end{tcolorbox}\end{minipage}\par\addvspace{1em}}
% A chapter's opening page: \trangchuong[câu dẫn]{màu}{Chương 1}{Tên chương}{hình}
\NewDocumentCommand{\trangchuong}{O{} m m m m}{%
  \par\ifdim\pagetotal>\z@\clearpage\fi\colorlet{lnaccent}{#2!55!black}\def\lenote@chapter{#4}%
  \setcounter{lnthm}{0}\setcounter{lnex}{0}\setcounter{lnfig}{0}\setcounter{lntab}{0}\setcounter{section}{0}%
  \thispagestyle{empty}\pagecolor{#2}%
  \vspace*{-\parskip}\noindent\begin{minipage}[t][\dimexpr\textheight-2\baselineskip\relax][t]{\linewidth}
    {\sffamily\fontsize{7.5}{9}\selectfont\color{lnink}\MakeUppercase{#3}\hfill\MakeUppercase{\lenote@book}\par}
    \vspace{1.5mm}{\color{lnink}\rule{\linewidth}{0.4pt}}\par
    \vfill
    \begin{center}\begin{tikzpicture}#5\end{tikzpicture}\end{center}
    \vfill
    {\raggedright\displayfont\fontsize{27}{31}\selectfont\color{lnink}#4\par}
    \if\relax\detokenize{#1}\relax\else\vspace{3mm}{\raggedright\fontsize{11}{15.5}\selectfont\itshape\color{lnink}#1\par}\fi
    \vspace{6mm}{\color{lnink}\rule{\linewidth}{0.4pt}}\par\vspace{1mm}
    {\sffamily\fontsize{8.5}{11}\selectfont\color{lnink}\@starttoc{toc}}
  \end{minipage}
  \clearpage\pagecolor{white}}
% Clean line pictures for openers: \hinhxucxac, \hinhcay, \hinhbieudo, \hinhsach; draw your own with style ink.
\tikzset{ink/.style={line width=1.4pt, line cap=round, line join=round, draw=lnink}}
\newcommand{\blob}[3]{\fill[white, opacity=0.35] (#1,#2) circle (#3);}
\newcommand{\hinhxucxac}{%
  \blob{0}{0}{2.4}
  \begin{scope}[rotate=-10]
    \filldraw[ink, fill=white, rounded corners=5pt] (-2.1,-1.1) rectangle (-0.3,0.7);
    \foreach \p in {(-1.65,0.25),(-1.2,-0.2),(-0.75,-0.65)} \fill[lnink] \p circle (0.14);
  \end{scope}
  \begin{scope}[rotate=12, shift={(1.25,0.35)}]
    \filldraw[ink, fill=white, rounded corners=5pt] (-0.9,-0.9) rectangle (0.9,0.9);
    \foreach \p in {(-0.45,0.45),(0.45,0.45),(-0.45,-0.45),(0.45,-0.45),(0,0)} \fill[lnink] \p circle (0.14);
  \end{scope}}
\newcommand{\hinhcay}{%
  \blob{0}{0}{2.4}
  \draw[ink] (0,1.4) -- (-1.2,0) (0,1.4) -- (1.2,0) (-1.2,0) -- (-1.8,-1.35) (-1.2,0) -- (-0.6,-1.35) (1.2,0) -- (0.6,-1.35) (1.2,0) -- (1.8,-1.35);
  \foreach \p in {(0,1.4),(-1.2,0),(1.2,0)} \filldraw[ink, fill=white] \p circle (0.32);
  \foreach \p in {(-1.8,-1.4),(-0.6,-1.4),(0.6,-1.4)} \filldraw[ink, fill=white] \p circle (0.25);
  \filldraw[ink, fill=lnink] (1.8,-1.4) circle (0.25);}
\newcommand{\hinhbieudo}{%
  \blob{0}{0}{2.4}
  \draw[ink] (-1.9,-1.4) -- (1.9,-1.4);
  \foreach \x/\h in {-1.4/0.45, -0.7/1.25, 0/1.95, 0.7/1.25, 1.4/0.45} \filldraw[ink, fill=white, rounded corners=1.5pt] (\x-0.24,-1.4) rectangle (\x+0.24,-1.4+\h);
  \draw[ink, dash pattern=on 0.1pt off 3.5pt] (-1.4,-0.75) .. controls (-0.5,1.35) and (0.5,1.35) .. (1.4,-0.75);}
\newcommand{\hinhsach}{%
  \blob{0}{0}{2.4}
  \filldraw[ink, fill=white] (0,-1.1) -- (-1.9,-0.8) -- (-1.9,1.3) -- (0,1.0) -- cycle;
  \filldraw[ink, fill=white] (0,-1.1) -- (1.9,-0.8) -- (1.9,1.3) -- (0,1.0) -- cycle;
  \draw[ink, line width=0.9pt] (-1.5,0.7) -- (-0.4,0.55) (-1.5,0.3) -- (-0.4,0.15) (-1.5,-0.1) -- (-0.4,-0.25) (0.4,0.55) -- (1.5,0.7) (0.4,0.15) -- (1.5,0.3);}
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

/** Where a chapter sits in its book: its number, the page it starts on, the book's title. */
export type LatexContext = { chapter: number; firstPage: number; book: string };

/** Text safe to put inside a TeX argument. */
function texText(s: string): string {
  return s.replace(/[\\{}$#^_%~\n\r]/g, ' ').replace(/&/g, '\\&').trim().slice(0, 200);
}

/** A whole document (with \documentclass) as is, or a body set on Lenote's page. */
function documentFor(source: string, ctx?: LatexContext): { main: string; bodyOffset: number } {
  if (/\\documentclass/.test(source)) return { main: source, bodyOffset: 0 };
  const c = ctx ?? { chapter: 1, firstPage: 1, book: '' };
  const head = `\\documentclass{lenote}\n\\lenotesetup{${Math.max(1, Math.floor(c.chapter))}}{${Math.max(1, Math.floor(c.firstPage))}}{${texText(c.book)}}\n\\begin{document}\n`;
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

/** A page's SVG leaves blank paper transparent: lay it on white, as the PDF is. */
function withWhitePage(svg: Buffer): Buffer {
  const s = svg.toString('utf8');
  const open = s.search(/<svg[\s>]/);
  const end = open < 0 ? -1 : s.indexOf('>', open);
  return end < 0 ? svg : Buffer.from(`${s.slice(0, end + 1)}<rect width="100%" height="100%" fill="#ffffff"/>${s.slice(end + 1)}`, 'utf8');
}

/** Pages as SVG documents, their text, and the page size in points. */
export type CompiledLatex = { pages: Buffer[]; texts: string[]; text: string; width: number; height: number };

/** Compile LaTeX into page pictures (SVG) and their text, numbered as `ctx` places the chapter in its book. Throws LatexError with the first TeX error and its line. */
export async function compileLatex(source: string, ctx?: LatexContext): Promise<CompiledLatex> {
  const ready = latexAvailability();
  if (!ready.ok) throw new LatexError(ready.reason);
  checkLatex(source);
  const { main, bodyOffset } = documentFor(source, ctx);

  return withPdf({ 'lenote.cls': CLASS + PICTURE_STYLE + THEME, 'main.tex': main }, bodyOffset, async (pdf, dir, info) => {
    const count = Number(info.match(/Pages:\s+(\d+)/)?.[1] ?? 0);
    if (!count) throw new LatexError('Tài liệu không có trang nào.');
    if (count > MAX_PAGES) throw new LatexError(`Tài liệu có ${count} trang; tối đa ${MAX_PAGES} trang mỗi chương.`);
    const size = info.match(/Page size:\s+([\d.]+) x ([\d.]+)/);
    const [w, h] = size ? [Number(size[1]), Number(size[2])] : [3, 4];

    // Each page as an SVG: vector text and drawings stay sharp at any size and on any screen.
    const pages: Buffer[] = new Array(count);
    for (let from = 1; from <= count; from += 4) {
      await Promise.all(Array.from({ length: Math.min(4, count - from + 1) }, async (_, k) => {
        const n = from + k, out = path.join(dir, `page-${n}.svg`);
        await run(which('pdftocairo')!, ['-svg', '-f', String(n), '-l', String(n), pdf, out], { timeout: 60_000 });
        pages[n - 1] = withWhitePage(await readFile(out));
      }));
    }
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
