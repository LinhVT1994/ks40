'use client';

import { useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { saveChapterProgressAction } from '@/features/member/actions/book';
import BookPager from './BookPager';

/** "Đọc kiểu sách" as a page of its own: the pager, saving progress when the chapter's last page shows. */
export default function BookReadView({ bookSlug, bookTitle, chapter, index, total, prevSlug, nextSlug, signedIn, alreadyRead }: {
  bookSlug: string; bookTitle: string;
  chapter: { id: string; title: string; slug: string; content: string };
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

  return (
    <BookPager
      key={chapter.id}
      bookTitle={bookTitle}
      chapterTitle={chapter.title}
      content={chapter.content}
      index={index}
      total={total}
      prevHref={prevSlug ? `/read/${bookSlug}/${prevSlug}` : null}
      nextHref={nextSlug ? `/read/${bookSlug}/${nextSlug}` : null}
      onFinish={markRead}
      onClose={() => router.push(`/books/${bookSlug}/${chapter.slug}`)}
    />
  );
}
