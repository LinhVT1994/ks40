import 'server-only';

import { revalidatePath } from 'next/cache';
import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { connectorBounds, connectorPath } from '@/features/books/design/connector';
import { designText, parseDesign, type BookDesign } from '@/features/books/design/types';

/**
 * Saving a chapter's page design, for the studio and the MCP tools alike: the design is checked as the reader checks
 * it, the chapter's text and reading time follow its pages (for search and readers who can't see the pages), and the
 * chapter's pages are refreshed. null turns the chapter back into a Markdown chapter, its text kept.
 */
export async function saveChapterDesign(chapterId: string, raw: unknown): Promise<{ success: true; design: BookDesign | null } | { success: false; error: string }> {
  const chapter = await db.chapter.findUnique({ where: { id: chapterId }, select: { slug: true, book: { select: { slug: true } } } });
  if (!chapter) return { success: false, error: 'Chương không tồn tại.' };

  if (raw === null) {
    await db.chapter.update({ where: { id: chapterId }, data: { design: Prisma.DbNull } });
    revalidate(chapter);
    return { success: true, design: null };
  }
  const parsed = parseDesign(raw);
  if (!parsed) return { success: false, error: 'Thiết kế cần ít nhất một trang.' };
  const design = withBounds(parsed);
  const content = designText(design);
  await db.chapter.update({
    where: { id: chapterId },
    data: { design, content, readTime: Math.max(1, Math.ceil(content.split(/\s+/).filter(Boolean).length / 200)) },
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
