'use server';

import { revalidatePath } from 'next/cache';
import { Prisma } from '@prisma/client';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { designText, parseDesign } from '@/features/books/design/types';

async function requireAdmin() {
  const session = await auth();
  if ((session?.user as { role?: string })?.role !== 'ADMIN') throw new Error('Unauthorized');
}

/**
 * Save a chapter's page design from the studio. The design is checked as any other (parseDesign); the chapter's text
 * follows its pages, for search, the reading time and readers who can't see the pages. Passing null turns the chapter
 * back into a Markdown chapter, its text kept.
 */
export async function saveChapterDesignAction(chapterId: string, raw: unknown): Promise<{ success: true; pages: number } | { success: false; error: string }> {
  await requireAdmin();
  const chapter = await db.chapter.findUnique({ where: { id: chapterId }, select: { id: true, slug: true, book: { select: { slug: true } } } });
  if (!chapter) return { success: false, error: 'Chương không tồn tại.' };

  if (raw === null) {
    await db.chapter.update({ where: { id: chapterId }, data: { design: Prisma.DbNull } });
    revalidate(chapter);
    return { success: true, pages: 0 };
  }
  const design = parseDesign(raw);
  if (!design) return { success: false, error: 'Thiết kế cần ít nhất một trang.' };
  const content = designText(design);
  await db.chapter.update({
    where: { id: chapterId },
    data: { design, content, readTime: Math.max(1, Math.ceil(content.split(/\s+/).filter(Boolean).length / 200)) },
  });
  revalidate(chapter);
  return { success: true, pages: design.pages.length };
}

function revalidate(chapter: { slug: string; book: { slug: string } }) {
  revalidatePath(`/books/${chapter.book.slug}`);
  revalidatePath(`/books/${chapter.book.slug}/${chapter.slug}`);
  revalidatePath(`/read/${chapter.book.slug}/${chapter.slug}`);
}
