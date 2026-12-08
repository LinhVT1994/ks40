import 'server-only';

import { revalidatePath } from 'next/cache';
import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { connectorBounds, connectorPath } from '@/features/books/design/connector';
import { designText, isLatexPicture, PAGE_H, PAGE_W, parseDesign, type BookDesign } from '@/features/books/design/types';

/**
 * Saving a chapter's page design, for the studio and the MCP tools alike: the design is checked as the reader checks
 * it, the chapter's text and reading time follow its pages (for search and readers who can't see the pages), and the
 * chapter's pages are refreshed. null turns the chapter back into a Markdown chapter, its text kept.
 */
export async function saveChapterDesign(chapterId: string, raw: unknown, opts: { content?: string; latex?: string } = {}): Promise<{ success: true; design: BookDesign | null; warnings?: string[] } | { success: false; error: string }> {
  const chapter = await db.chapter.findUnique({ where: { id: chapterId }, select: { slug: true, book: { select: { slug: true } } } });
  if (!chapter) return { success: false, error: 'Chương không tồn tại.' };

  if (raw === null) {
    await db.chapter.update({ where: { id: chapterId }, data: { design: Prisma.DbNull, latex: null } });
    revalidate(chapter);
    return { success: true, design: null };
  }
  const parsed = parseDesign(raw);
  if (!parsed) return { success: false, error: 'Thiết kế cần ít nhất một trang.' };
  const { design: drawn, warnings } = await withPictures(parsed);
  const design = withBounds(drawn);
  // A chapter laid out by hand drops its LaTeX source; one compiled from LaTeX keeps it, with the text read from its PDF.
  const content = opts.content ?? designText(design);
  await db.chapter.update({
    where: { id: chapterId },
    data: { design, content, latex: opts.latex ?? null, readTime: Math.max(1, Math.ceil(content.split(/\s+/).filter(Boolean).length / 200)) },
  });
  revalidate(chapter);
  return { success: true, design, ...(warnings.length ? { warnings } : {}) };
}

const PICTURES_PER_SAVE = 24;
const madePictures = new Map<string, string>();

/** A LaTeX drawing compiled and stored as SVG; the same source is made once. */
export async function renderLatexPicture(tex: string): Promise<{ success: true; src: string; key: string; ratio: number } | { success: false; error: string; line?: number }> {
  const { compileLatexPicture, pictureKey, LatexError } = await import('./latex');
  const key = pictureKey(tex);
  try {
    const out = await compileLatexPicture(tex);
    let src = madePictures.get(key);
    if (!src) {
      const { storeImage } = await import('@/lib/image-store');
      src = await storeImage(out.svg, { mime: 'image/svg+xml', ext: 'svg' });
      madePictures.set(key, src);
    }
    return { success: true, src, key, ratio: out.height / out.width };
  } catch (err) {
    if (err instanceof LatexError) return { success: false, error: err.message, line: err.line };
    throw err;
  }
}

/** LaTeX drawings whose source changed (or that were never made) compiled now; those that fail keep no picture. */
async function withPictures(d: BookDesign): Promise<{ design: BookDesign; warnings: string[] }> {
  const warnings: string[] = [];
  const todo = d.pages.flatMap((p, pi) => p.elements.map((e, ei) => ({ e, pi, ei })))
    .filter(({ e }) => e.type === 'math' && isLatexPicture(e.tex));
  if (!todo.length) return { design: d, warnings };
  const { latexAvailability, pictureKey } = await import('./latex');
  const stale = todo.filter(({ e }) => e.type === 'math' && (!e.src || e.key !== pictureKey(e.tex)));
  if (!stale.length) return { design: d, warnings };
  const ready = latexAvailability();
  const pages = d.pages.map(p => ({ ...p, elements: [...p.elements] }));
  let made = 0;
  for (const { e, pi, ei } of stale) {
    if (e.type !== 'math') continue;
    let result: Awaited<ReturnType<typeof renderLatexPicture>>;
    if (!ready.ok) result = { success: false, error: ready.reason };
    else if (made >= PICTURES_PER_SAVE) result = { success: false, error: `Mỗi lần lưu dịch tối đa ${PICTURES_PER_SAVE} hình; lưu lại để dịch tiếp.` };
    else { result = await renderLatexPicture(e.tex); made++; }
    if (result.success) pages[pi].elements[ei] = { ...e, src: result.src, key: result.key };
    else {
      pages[pi].elements[ei] = { ...e, src: undefined, key: undefined };
      warnings.push(`Trang ${pi + 1}, hình LaTeX "${e.id}": ${result.error}`);
    }
  }
  return { design: { ...d, pages }, warnings };
}

/** Connectors keep a box of where they were last drawn, which orders the chapter's words; refresh it. */
export function withBounds(d: BookDesign): BookDesign {
  return { ...d, pages: d.pages.map(p => ({ ...p, elements: p.elements.map(e => (e.type === 'connector' ? { ...e, ...connectorBounds(connectorPath(e, p.elements)) } : e)) })) };
}

function revalidate(chapter: { slug: string; book: { slug: string } }) {
  revalidatePath(`/books/${chapter.book.slug}`);
  revalidatePath(`/books/${chapter.book.slug}/${chapter.slug}`);
  revalidatePath(`/read/${chapter.book.slug}/${chapter.slug}`);
}

/**
 * A chapter written in LaTeX: compiled (see latex.ts), each page stored as a picture and laid on a page of its own,
 * with the page's text as the picture's description, the source kept for the next edit.
 */
/** Where a chapter sits in its book, for LaTeX: its number, and its first page after the pages of the chapters before it. */
export async function latexContext(chapterId: string) {
  const ch = await db.chapter.findUnique({ where: { id: chapterId }, select: { order: true, bookId: true, book: { select: { title: true } } } });
  if (!ch) return undefined;
  const before = await db.chapter.findMany({ where: { bookId: ch.bookId, order: { lt: ch.order } }, select: { design: true } });
  const pages = before.reduce((n, c) => n + (Array.isArray((c.design as { pages?: unknown } | null)?.pages) ? (c.design as { pages: unknown[] }).pages.length : 0), 0);
  return { chapter: before.length + 1, firstPage: pages + 1, book: ch.book.title };
}

export async function saveChapterLatex(chapterId: string, source: string): Promise<{ success: true; pages: number; text: string } | { success: false; error: string; line?: number }> {
  const { compileLatex, LatexError } = await import('./latex');
  const { storeImage } = await import('@/lib/image-store');
  let out;
  try { out = await compileLatex(source, await latexContext(chapterId)); } catch (err) {
    if (err instanceof LatexError) return { success: false, error: err.message, line: err.line };
    throw err;
  }
  const urls = await Promise.all(out.pages.map(buf => storeImage(buf, { mime: 'image/svg+xml', ext: 'svg' })));
  const pages = urls.map((src, i) => ({
    id: `l${i + 1}`, bg: { color: '#ffffff' },
    elements: [{ id: `l${i + 1}img`, type: 'image', x: 0, y: 0, w: PAGE_W, h: PAGE_H, src, fit: 'contain', alt: (out.texts[i] ?? '').replace(/\s+/g, ' ').slice(0, 290) || `Trang ${i + 1}` }],
  }));
  const r = await saveChapterDesign(chapterId, { pages }, { content: out.text || ' ', latex: source });
  return r.success ? { success: true, pages: pages.length, text: out.text } : r;
}
