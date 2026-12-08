import type { Metadata } from 'next';
import { cache } from 'react';
import { notFound, redirect } from 'next/navigation';
import { auth } from '@/auth';
import { getSiteFeatures } from '@/lib/features';
import { getChapterAction } from '@/features/member/actions/book';
import BookReadView from '@/features/member/components/BookReadView';
import { parseDesign } from '@/features/books/design/types';

// "Đọc kiểu sách": a chapter in pages, on a page of its own. The chapter's own page stays the one for search engines.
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
    robots: { index: false, follow: true },
  };
}

export default async function BookReadPage({ params }: Props) {
  const { slug, chapterSlug } = await params;
  if (!(await getSiteFeatures()).books) notFound();
  const [data, session] = await Promise.all([loadChapter(slug, chapterSlug), auth()]);
  if (!data) notFound();
  const { book, chapter, chapters, prev, next, hasAccess, readChapterIds } = data;
  const design = hasAccess && 'design' in chapter ? parseDesign(chapter.design) : null;
  // Locked or empty: the chapter's page says why and how to get in.
  if (!hasAccess || (!chapter.content && !design)) redirect(`/books/${slug}/${chapterSlug}`);

  return (
    <BookReadView
      bookSlug={book.slug}
      bookTitle={book.title}
      chapter={{ id: chapter.id, title: chapter.title, slug: chapter.slug, content: chapter.content }}
      design={design}
      index={chapters.findIndex(c => c.id === chapter.id)}
      total={chapters.length}
      prevSlug={prev?.slug ?? null}
      nextSlug={next?.slug ?? null}
      signedIn={!!session?.user}
      alreadyRead={readChapterIds.includes(chapter.id)}
    />
  );
}
