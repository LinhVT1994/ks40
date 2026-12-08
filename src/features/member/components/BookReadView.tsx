'use client';

import { useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { saveChapterProgressAction } from '@/features/member/actions/book';
import BookPager from './BookPager';
import DesignedPager from '@/features/books/design/DesignedPager';
import type { BookDesign } from '@/features/books/design/types';

/** "Đọc kiểu sách" as a page of its own: the pager, saving progress when the chapter's last page shows. */
export default function BookReadView({ bookSlug, bookTitle, chapter, design, index, total, prevSlug, nextSlug, signedIn, alreadyRead }: {
  bookSlug: string; bookTitle: string;
  chapter: { id: string; title: string; slug: string; content: string };
  /** A chapter designed page by page: its pages, as laid out. */
  design?: BookDesign | null;
  index: number; total: number;
  prevSlug: string | null; nextSlug: string | null;
  signedIn: boolean; alreadyRead: boolean;
}) {
  const router = useRouter();
  const saving = useRef(alreadyRead);
  const markRead = useCallback(() => {
    if (!signedIn || saving.current) return;
    saving.current = true;
    saveChapterProgressAction(chapter.id).then(r => { if (!r.success) saving.current = false; });
  }, [signedIn, chapter.id]);

  const prevHref = prevSlug ? `/read/${bookSlug}/${prevSlug}` : null;
  const nextHref = nextSlug ? `/read/${bookSlug}/${nextSlug}` : null;
  const close = () => router.push(`/books/${bookSlug}/${chapter.slug}`);
  if (design) {
    return <DesignedPager key={chapter.id} chapterTitle={chapter.title} design={design} prevHref={prevHref} nextHref={nextHref} onFinish={markRead} onClose={close} />;
  }
  return (
    <BookPager
      key={chapter.id}
      bookTitle={bookTitle}
      chapterTitle={chapter.title}
      content={chapter.content}
      index={index}
      total={total}
      prevHref={prevHref}
      nextHref={nextHref}
      onFinish={markRead}
      onClose={close}
    />
  );
}
