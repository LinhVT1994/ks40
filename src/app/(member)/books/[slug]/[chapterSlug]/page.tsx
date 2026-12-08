import type { Metadata } from 'next';
import { cache } from 'react';
import { notFound } from 'next/navigation';
import { auth } from '@/auth';
import { getSiteFeatures } from '@/lib/features';
import { getChapterAction } from '@/features/member/actions/book';
import { parseHeadings } from '@/lib/slugify';
import ChapterReaderLayout from '@/features/member/components/ChapterReaderLayout';
import { parseDesign } from '@/features/books/design/types';

// Metadata and the page read the same chapter: once per request.
const loadChapter = cache(getChapterAction);

type Props = { params: Promise<{ slug: string; chapterSlug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, chapterSlug } = await params;
  if (!(await getSiteFeatures()).books) return {};
  const data = await loadChapter(slug, chapterSlug);
  if (!data) return {};
  return {
    title: `${data.chapter.title} · ${data.book.title}`,
    alternates: { canonical: `/books/${slug}/${chapterSlug}` },
  };
}

export default async function BookReaderPage({ params }: Props) {
  const { slug, chapterSlug } = await params;

  // Books are off unless an admin turns them on in Cài đặt → Tính năng.
  if (!(await getSiteFeatures()).books) notFound();
  const [data, session] = await Promise.all([loadChapter(slug, chapterSlug), auth()]);
  if (!data) notFound();

  const { book, chapter, chapters, prev, next, hasAccess, canAccessBook, readChapterIds } = data;
  const design = hasAccess && 'design' in chapter ? parseDesign(chapter.design) : null;
  // A designed chapter has no headings of its own to list (its text lives on the pages).
  const headings = chapter.content && !design ? parseHeadings(chapter.content) : [];

  return (
    <ChapterReaderLayout
      book={{ ...book, chapters: chapters.map(c => ({ ...c, isCompleted: readChapterIds.includes(c.id) })) }}
      currentChapter={chapter}
      prevChapter={prev ?? null}
      nextChapter={next ?? null}
      headings={headings}
      design={design}
      hasAccess={hasAccess}
      canAccessBook={canAccessBook}
      signedIn={!!session?.user}
      alreadyRead={readChapterIds.includes(chapter.id)}
    />
  );
}
