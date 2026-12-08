import 'server-only';

import { revalidatePath } from 'next/cache';
import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { connectorBounds, connectorPath } from '@/features/books/design/connector';
import { designText, PAGE_H, PAGE_W, parseDesign, type BookDesign } from '@/features/books/design/types';

/**
 * Saving a chapter's page design, for the studio and the MCP tools alike: the design is checked as the reader checks
 * it, the chapter's text and reading time follow its pages (for search and readers who can't see the pages), and the
 * chapter's pages are refreshed. null turns the chapter back into a Markdown chapter, its text kept.
 */
export async function saveChapterDesign(chapterId: string, raw: unknown, opts: { content?: string; latex?: string } = {}): Promise<{ success: true; design: BookDesign | null } | { success: false; error: string }> {
  const chapter = await db.chapter.findUnique({ where: { id: chapterId }, select: { slug: true, book: { select: { slug: true } } } });
  if (!chapter) return { success: false, error: 'Chương không tồn tại.' };

  if (raw === null) {
    await db.chapter.update({ where: { id: chapterId }, data: { design: Prisma.DbNull, latex: null } });
    revalidate(chapter);
    return { success: true, design: null };
  }
  const parsed = parseDesign(raw);
  if (!parsed) return { success: false, error: 'Thiết kế cần ít nhất một trang.' };
  const design = withBounds(parsed);
  // A chapter laid out by hand drops its LaTeX source; one compiled from LaTeX keeps it, with the text read from its PDF.
  const content = opts.content ?? designText(design);
  await db.chapter.update({
    where: { id: chapterId },
    data: { design, content, latex: opts.latex ?? null, readTime: Math.max(1, Math.ceil(content.split(/\s+/).filter(Boolean).length / 200)) },
  });
  revalidate(chapter);
  return { success: true, design };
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
export async function saveChapterLatex(chapterId: string, source: string): Promise<{ success: true; pages: number; text: string } | { success: false; error: string; line?: number }> {
  const { compileLatex, LatexError } = await import('./latex');
  const { storeImage } = await import('@/lib/image-store');
  let out;
  try { out = await compileLatex(source); } catch (err) {
    if (err instanceof LatexError) return { success: false, error: err.message, line: err.line };
    throw err;
  }
  const urls = await Promise.all(out.pages.map(buf => storeImage(buf, { mime: 'image/webp', ext: 'webp' })));
  const pages = urls.map((src, i) => ({
    id: `l${i + 1}`, bg: { color: '#ffffff' },
    elements: [{ id: `l${i + 1}img`, type: 'image', x: 0, y: 0, w: PAGE_W, h: PAGE_H, src, fit: 'contain', alt: (out.texts[i] ?? '').replace(/\s+/g, ' ').slice(0, 290) || `Trang ${i + 1}` }],
  }));
  const r = await saveChapterDesign(chapterId, { pages }, { content: out.text || ' ', latex: source });
  return r.success ? { success: true, pages: pages.length, text: out.text } : r;
}
