import { notFound, redirect } from 'next/navigation';
import { getBookAdminAction } from '@/features/admin/actions/book';
import { parseDesign } from '@/features/books/design/types';
import DesignStudio from '@/features/books/studio/DesignStudio';
import LatexStudio from '@/features/books/studio/LatexStudio';

export const metadata = { title: 'Studio sách' };

/** A chapter's editor, by its book's way of writing: the studio for a designed book, the LaTeX editor for a LaTeX one. */
export default async function ChapterDesignPage({ params }: { params: Promise<{ id: string; chapterId: string }> }) {
  const { id, chapterId } = await params;
  const book = await getBookAdminAction(id);
  const chapter = book?.chapters.find(c => c.id === chapterId);
  if (!book || !chapter) notFound();
  if (book.format === 'MARKDOWN') redirect(`/admin/books/${book.id}/chapters/${chapter.id}`);

  if (book.format === 'LATEX') {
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
