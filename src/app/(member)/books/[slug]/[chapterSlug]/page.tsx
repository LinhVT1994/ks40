import { notFound } from 'next/navigation';
import { getSiteFeatures } from '@/lib/features';
import { getChapterAction } from '@/features/member/actions/book';
import { parseHeadings } from '@/lib/slugify';
import ChapterReaderLayout from '@/features/member/components/ChapterReaderLayout';

export default async function BookReaderPage({
  params,
}: {
  params: Promise<{ slug: string; chapterSlug: string }>;
}) {
  const { slug, chapterSlug } = await params;

  // Books are off unless an admin turns them on in Cài đặt → Tính năng.
  if (!(await getSiteFeatures()).books) notFound();
  const data = await getChapterAction(slug, chapterSlug);
  if (!data) notFound();

  const { book, chapter, chapters, prev, next, readChapterIds } = data!;

  const headings = chapter.content ? parseHeadings(chapter.content) : [];

  const chaptersWithCompletion = chapters.map((c: typeof chapters[number]) => ({
    ...c,
    isCompleted: readChapterIds.includes(c.id),
  }));

  return (
    <ChapterReaderLayout
      book={{ ...book, chapters: chaptersWithCompletion }}
      currentChapter={chapter}
      prevChapter={prev ?? null}
      nextChapter={next ?? null}
      headings={headings}
    />
  );
}
