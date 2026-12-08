import { notFound } from 'next/navigation';
import { getBookAdminAction } from '@/features/admin/actions/book';
import { parseDesign } from '@/features/books/design/types';
import DesignStudio from '@/features/books/studio/DesignStudio';

export const metadata = { title: 'Studio sách' };

/** The book studio: a chapter designed page by page. A chapter without a design starts from a cover page. */
export default async function ChapterDesignPage({ params }: { params: Promise<{ id: string; chapterId: string }> }) {
  const { id, chapterId } = await params;
  const book = await getBookAdminAction(id);
  const chapter = book?.chapters.find(c => c.id === chapterId);
  if (!book || !chapter) notFound();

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
