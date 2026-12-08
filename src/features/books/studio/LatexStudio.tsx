'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, ArrowLeft, ChevronDown, Eye, LayoutTemplate, Loader2, Play, Save } from 'lucide-react';
import { previewLatexAction, saveChapterLatexAction } from '@/features/books/actions/design';

/*
 * The studio's LaTeX mode: the chapter's source on the left, its pages as the server's TeX sets them on the right.
 * "Dịch thử" compiles without saving; "Lưu" compiles and publishes. Errors point at their line.
 */

type Props = {
  bookId: string; bookTitle: string; bookSlug: string;
  chapter: { id: string; title: string; slug: string };
  initial: string | null;
  hasPages: boolean;
};

const STARTER = String.raw`\section*{Tên chương}

Đoạn mở đầu. Công thức trong dòng $a^2 + b^2 = c^2$, và công thức riêng:
\[ \sum_{k=1}^{n} k = \frac{n(n+1)}{2} \]

\begin{tcolorbox}[colback=blue!4, colframe=blue!50, title=Ghi nhớ]
Một trang một ý. Dùng \verb|\newpage| để sang trang.
\end{tcolorbox}

\newpage
\section*{Một sơ đồ}
\begin{center}
\begin{tikzpicture}[node distance=10mm, b/.style={draw, rounded corners, fill=blue!8, minimum width=28mm, minimum height=9mm}]
  \node[b] (a) {Ý tưởng};
  \node[b, below=of a] (b) {Bản nháp};
  \node[b, below=of b] (c) {Xuất bản};
  \draw[-{Stealth}] (a) -- (b);
  \draw[-{Stealth}] (b) -- (c);
\end{tikzpicture}
\end{center}
`;

const SNIPPETS: { label: string; code: string }[] = [
  { label: 'Trang mới', code: '\n\\newpage\n' },
  { label: 'Tiêu đề mục', code: '\\section*{Tiêu đề}\n' },
  { label: 'Công thức', code: '\\[ f(x) = \\int_0^x t^2 \\, dt \\]\n' },
  { label: 'Danh sách', code: '\\begin{itemize}\n  \\item Ý một\n  \\item Ý hai\n\\end{itemize}\n' },
  { label: 'Bảng', code: '\\begin{center}\n\\begin{tabular}{lrr}\n\\toprule\nTên & Cỡ & Dùng cho \\\\\n\\midrule\nspace-2 & 8px & cặp liền nhau \\\\\nspace-4 & 16px & trong nhóm \\\\\n\\bottomrule\n\\end{tabular}\n\\end{center}\n' },
  { label: 'Hộp ghi chú', code: '\\begin{tcolorbox}[colback=yellow!8, colframe=orange!70, title=Lưu ý]\nNội dung.\n\\end{tcolorbox}\n' },
  { label: 'Sơ đồ quy trình', code: '\\begin{center}\n\\begin{tikzpicture}[node distance=8mm, b/.style={draw, rounded corners, fill=blue!8, minimum height=9mm}]\n  \\node[b] (a) {Bước 1};\n  \\node[b, right=of a] (b) {Bước 2};\n  \\node[b, right=of b] (c) {Bước 3};\n  \\draw[-{Stealth}] (a) -- (b);\n  \\draw[-{Stealth}] (b) -- (c);\n\\end{tikzpicture}\n\\end{center}\n' },
  { label: 'Cây quyết định', code: "\\begin{center}\n\\begin{tikzpicture}[font=\\small, >={Stealth},\n  q/.style={diamond, draw=orange!80!black, fill=yellow!18, aspect=2.2, inner sep=1pt, align=center},\n  a/.style={draw, rounded corners=3pt, minimum width=20mm, minimum height=9mm, align=center},\n  lbl/.style={fill=white, inner sep=1.5pt, font=\\footnotesize}]\n  \\node[q] (r) at (0,0) {Cùng một ý?};\n  \\node[q] (x) at (-3,-2.2) {Một cặp\\\\liền nhau?};\n  \\node[q] (y) at (3,-2.2) {Cùng\\\\khu vực?};\n  \\node[a, fill=green!10, draw=green!50!black] (x1) at (-4.4,-4.6) {\\textbf{8px}\\\\space-2};\n  \\node[a, fill=blue!8, draw=blue!60] (x2) at (-1.5,-4.6) {\\textbf{16px}\\\\space-4};\n  \\node[a, fill=violet!10, draw=violet!70] (y1) at (1.5,-4.6) {\\textbf{24px}\\\\space-6};\n  \\node[a, fill=red!8, draw=red!60] (y2) at (4.4,-4.6) {\\textbf{48px}\\\\space-12};\n  \\foreach \\p/\\c/\\l in {r/x/Có, r/y/Không, x/x1/Có, x/x2/Không, y/y1/Có, y/y2/Không}\n    \\draw[->] (\\p.south) -- ++(0,-0.35) -| node[lbl, pos=0.25] {\\l} (\\c.north);\n\\end{tikzpicture}\n\\end{center}\n" },
];

export default function LatexStudio({ bookId, bookTitle, bookSlug, chapter, initial, hasPages }: Props) {
  const [source, setSource] = useState(initial ?? STARTER);
  const [saved, setSaved] = useState(initial ?? '');
  const [pages, setPages] = useState<string[] | null>(null);
  const [error, setError] = useState<{ message: string; line?: number } | null>(null);
  const [busy, setBusy] = useState<'preview' | 'save' | null>(null);
  const [menu, setMenu] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const gutter = useRef<HTMLDivElement>(null);
  const dirty = source !== saved;
  const lines = source.split('\n').length;

  const jumpTo = useCallback((line: number) => {
    const ta = area.current;
    if (!ta) return;
    const all = ta.value.split('\n');
    const start = all.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0);
    ta.focus();
    ta.setSelectionRange(start, start + (all[line - 1]?.length ?? 0));
    ta.scrollTop = Math.max(0, (line - 6) * 20);
  }, []);

  const preview = useCallback(async () => {
    if (busy) return;
    setBusy('preview'); setError(null);
    try {
      const r = await previewLatexAction(source);
      if (r.success) setPages(r.pages);
      else setError({ message: r.error, line: r.line });
    } catch { toast.error('Không dịch được. Thử lại sau.'); }
    finally { setBusy(null); }
  }, [busy, source]);

  const save = useCallback(async () => {
    if (busy) return;
    if (!initial && hasPages && !saved && !confirm('Chương này đang có nội dung. Lưu bản LaTeX sẽ thay toàn bộ nội dung cũ. Tiếp tục?')) return;
    setBusy('save'); setError(null);
    try {
      const r = await saveChapterLatexAction(chapter.id, source);
      if (r.success) { setSaved(source); toast.success(`Đã lưu ${r.pages} trang`); void preview(); }
      else setError({ message: r.error, line: 'line' in r ? r.line : undefined });
    } catch { toast.error('Không lưu được. Thử lại sau.'); }
    finally { setBusy(null); }
  }, [busy, chapter.id, hasPages, initial, preview, saved, source]);

  // Compile once on open, so the right side shows the pages as they are.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    void preview();
  }, [preview]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); void save(); }
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); void preview(); }
    };
    const onLeave = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('beforeunload', onLeave);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('beforeunload', onLeave); };
  }, [dirty, preview, save]);

  const insert = (code: string) => {
    const ta = area.current;
    if (!ta) return;
    const { selectionStart: a, selectionEnd: b } = ta;
    const next = source.slice(0, a) + code + source.slice(b);
    setSource(next);
    requestAnimationFrame(() => { ta.focus(); ta.setSelectionRange(a + code.length, a + code.length); });
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); insert('  '); }
  };

  const leave = (e: React.MouseEvent) => { if (dirty && !confirm('Bạn chưa lưu thay đổi. Vẫn rời đi?')) e.preventDefault(); };

  return (
    <div className="fixed inset-0 z-[80] flex flex-col bg-[#f3f3f5] text-zinc-800 dark:bg-zinc-950 dark:text-zinc-100">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-black/5 bg-white px-3 dark:border-white/10 dark:bg-zinc-900">
        <Link href={`/admin/books/${bookId}/chapters`} onClick={leave}
          className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-zinc-100 dark:hover:bg-white/10" title="Về danh sách chương"><ArrowLeft className="h-4 w-4" /></Link>
        <div className="mr-2 min-w-0">
          <p className="truncate text-[11px] uppercase tracking-wider text-zinc-500">{bookTitle} · Studio sách · LaTeX</p>
          <p className="truncate text-sm font-semibold">{chapter.title}</p>
        </div>
        <div className="mx-auto flex items-center gap-1 rounded-xl bg-zinc-100 p-1 dark:bg-white/5">
          <Link href="?mode=pages" onClick={leave} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium text-zinc-600 hover:bg-white dark:text-zinc-300 dark:hover:bg-white/10">
            <LayoutTemplate className="h-4 w-4" />Thiết kế trang
          </Link>
          <span className="inline-flex h-8 items-center rounded-lg bg-white px-3 font-serif text-[13px] font-semibold shadow-sm dark:bg-white/15">LaTeX</span>
        </div>
        <div className="relative">
          <button type="button" onClick={() => setMenu(v => !v)} className="inline-flex h-9 items-center gap-1 rounded-lg px-3 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-white/10">
            Chèn mẫu<ChevronDown className="h-3.5 w-3.5" />
          </button>
          {menu && (
            <div className="absolute right-0 top-11 z-20 w-48 overflow-hidden rounded-xl border border-black/5 bg-white py-1 text-[13px] shadow-xl dark:border-white/10 dark:bg-zinc-900">
              {SNIPPETS.map(s => (
                <button key={s.label} type="button" onClick={() => { insert(s.code); setMenu(false); }}
                  className="block w-full px-3 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-white/10">{s.label}</button>
              ))}
            </div>
          )}
        </div>
        <button type="button" onClick={preview} disabled={!!busy} title="Dịch thử, chưa lưu (⌘↵)"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium hover:bg-zinc-100 disabled:opacity-60 dark:hover:bg-white/10">
          {busy === 'preview' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}Dịch thử
        </button>
        <a href={`/read/${bookSlug}/${chapter.slug}`} target="_blank" rel="noreferrer" title={dirty ? 'Lưu trước để xem bản mới nhất' : 'Xem như người đọc'}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-white/10"><Eye className="h-4 w-4" />Xem thử</a>
        <button type="button" onClick={save} disabled={!!busy} title="Dịch và lưu (⌘S)"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-zinc-900 px-4 text-sm font-semibold text-white transition hover:bg-zinc-700 disabled:opacity-60 dark:bg-white dark:text-zinc-900">
          {busy === 'save' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{dirty ? 'Lưu' : 'Đã lưu'}
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Source */}
        <section className="flex min-w-0 flex-1 flex-col border-r border-black/5 bg-white dark:border-white/10 dark:bg-zinc-900">
          <div className="flex min-h-0 flex-1 font-mono text-[13px] leading-5">
            <div ref={gutter} aria-hidden className="w-12 shrink-0 overflow-hidden bg-zinc-50 py-3 pr-2 text-right text-zinc-400 select-none dark:bg-white/5">
              {Array.from({ length: lines }, (_, i) => (
                <div key={i} className={error?.line === i + 1 ? 'bg-red-100 font-semibold text-red-600 dark:bg-red-500/20' : undefined}>{i + 1}</div>
              ))}
            </div>
            <textarea ref={area} value={source} onChange={e => setSource(e.target.value)} onKeyDown={onKeyDown}
              onScroll={e => { if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop; }}
              spellCheck={false} wrap="off" aria-label="Mã LaTeX của chương"
              className="min-h-0 flex-1 resize-none bg-transparent px-3 py-3 outline-none" />
          </div>
          {error ? (
            <button type="button" onClick={() => error.line && jumpTo(error.line)}
              className="flex items-start gap-2 border-t border-red-200 bg-red-50 px-4 py-2.5 text-left text-[13px] text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span>{error.message}{error.line ? ' — bấm để tới dòng đó' : ''}</span>
            </button>
          ) : (
            <p className="border-t border-black/5 px-4 py-2 text-[12px] text-zinc-500 dark:border-white/10">
              Viết phần thân: Lenote lo khổ trang, phông chữ tiếng Việt và các gói amsmath, tikz, tcolorbox, booktabs. <code>\newpage</code> để sang trang. ⌘↵ dịch thử · ⌘S lưu.
            </p>
          )}
        </section>

        {/* Pages */}
        <section className="relative flex w-[44%] max-w-[640px] shrink-0 flex-col">
          <div className="flex h-9 shrink-0 items-center justify-between px-4 text-[12px] text-zinc-500">
            <span>{pages ? `${pages.length} trang` : 'Xem trước'}{dirty && pages ? ' · chưa lưu' : ''}</span>
            {busy && <span className="inline-flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" />Đang dịch… lần đầu có thể mất một phút</span>}
          </div>
          <div className={`min-h-0 flex-1 space-y-5 overflow-y-auto px-6 pb-8 transition-opacity ${busy ? 'opacity-50' : ''}`}>
            {pages?.map((src, i) => (
              <figure key={i} className="mx-auto max-w-[480px]">
                {/* eslint-disable-next-line @next/next/no-img-element -- a data URL from the compiler */}
                <img src={src} alt={`Trang ${i + 1}`} className="w-full rounded-md bg-white shadow-[0_2px_12px_rgba(0,0,0,0.08)]" />
                <figcaption className="mt-1.5 text-center text-[11px] text-zinc-400">{i + 1}</figcaption>
              </figure>
            ))}
            {!pages && !busy && <p className="pt-20 text-center text-sm text-zinc-400">Bấm “Dịch thử” để xem các trang.</p>}
          </div>
        </section>
      </div>
    </div>
  );
}
