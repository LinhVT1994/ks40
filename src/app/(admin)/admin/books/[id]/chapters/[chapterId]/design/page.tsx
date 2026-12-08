import { notFound } from 'next/navigation';
import { getBookAdminAction } from '@/features/admin/actions/book';
import { parseDesign } from '@/features/books/design/types';
import DesignStudio from '@/features/books/studio/DesignStudio';
import LatexStudio from '@/features/books/studio/LatexStudio';

export const metadata = { title: 'Studio sách' };

/**
 * The book studio: a chapter designed page by page (a chapter without a design starts from a cover page), or written in
 * LaTeX (?mode=latex; where a chapter written in LaTeX opens).
 */
export default async function ChapterDesignPage({ params, searchParams }: {
  params: Promise<{ id: string; chapterId: string }>;
  searchParams: Promise<{ mode?: string }>;
}) {
  const [{ id, chapterId }, { mode }] = await Promise.all([params, searchParams]);
  const book = await getBookAdminAction(id);
  const chapter = book?.chapters.find(c => c.id === chapterId);
  if (!book || !chapter) notFound();

  const latex = mode === 'latex' || (mode !== 'pages' && !!chapter.latex);
  if (latex) {
    return (
      <LatexStudio
        bookId={book.id}
        bookTitle={book.title}
        bookSlug={book.slug}
        chapter={{ id: chapter.id, title: chapter.title, slug: chapter.slug }}
        initial={chapter.latex}
        hasPages={!!chapter.design || !!chapter.content.trim()}
      />
    );
  }

  return (
    <DesignStudio
      bookId={book.id}
      bookTitle={book.title}
      bookSlug={book.slug}
      chapter={{ id: chapter.id, title: chapter.title, slug: chapter.slug }}
      initial={parseDesign(chapter.design)}
    />
  );
}
