'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookOpen, BookOpenText, Check, ChevronLeft, ChevronRight, Clock, Lock, PartyPopper, Star } from 'lucide-react';
import dynamic from 'next/dynamic';
const MarkdownViewer = dynamic(() => import('@/components/shared/MarkdownViewer'), { ssr: false });
import DesignedPage from '@/features/books/design/DesignedPage';
import type { BookDesign } from '@/features/books/design/types';

/*
 * One chapter of a book: where it sits (the book, "Chương 3/12", minutes), its text, or why it is locked and how to
 * open it; then the way on: the next chapter, the one before, or the end of the book.
 */

type Link_ = { title: string; slug: string } | null | undefined;

type ChapterReaderProps = {
  bookSlug: string;
  bookTitle: string;
  audience: string;
  chapter: { title: string; content: string; readTime: number };
  /** A chapter designed page by page: shown as its pages, one under another. */
  design?: BookDesign | null;
  /** 0-based place in the book, and how many chapters it has. */
  index: number;
  total: number;
  prevChapter?: Link_;
  nextChapter?: Link_;
  hasAccess: boolean;
  signedIn: boolean;
  /** Marked read (now or before). */
  done: boolean;
  /** Opens the chapter in pages, like a book (when there is text to page through). */
  /** Where "Đọc kiểu sách" opens this chapter in pages, when it can. */
  bookModeHref?: string;
};

function Locked({ audience, signedIn, bookSlug }: { audience: string; signedIn: boolean; bookSlug: string }) {
  const here = usePathname();
  const premium = audience === 'PREMIUM';
  const needLogin = !signedIn;
  return (
    <div className="my-10 rounded-3xl border border-line bg-gradient-to-b from-amber-400/[0.07] to-transparent px-6 py-10 text-center">
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-600 dark:text-amber-400">
        {premium ? <Star className="h-6 w-6 fill-current" /> : <Lock className="h-6 w-6" />}
      </span>
      <h2 className="mt-4 text-xl font-semibold tracking-tight text-ink">
        {needLogin ? 'Đăng nhập để đọc chương này' : premium ? 'Chương này dành cho thành viên Premium' : 'Chương này dành cho thành viên'}
      </h2>
      <p className="mx-auto mt-2 max-w-md text-[15px] leading-relaxed text-muted">
        {needLogin
          ? 'Tài khoản Lenote miễn phí. Đăng nhập xong bạn quay lại đúng chương này, tiến độ đọc được lưu theo từng chương.'
          : 'Các chương miễn phí của cuốn sách vẫn đọc được. Xem mục lục để chọn chương khác.'}
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        {needLogin && (
          <Link href={`/login?callbackUrl=${encodeURIComponent(here)}`} className="ui-pill ui-pill-primary">Đăng nhập</Link>
        )}
        <Link href={`/books/${bookSlug}#muc-luc`} className="ui-pill ui-pill-glass">Xem mục lục</Link>
      </div>
    </div>
  );
}

export default function ChapterReader({
  bookSlug, bookTitle, audience, chapter, design, index, total, prevChapter, nextChapter, hasAccess, signedIn, done, bookModeHref,
}: ChapterReaderProps) {
  const last = !nextChapter;

  return (
    <div className="relative flex w-full min-w-0 flex-1 flex-col">
      <div className="flex w-full flex-1 justify-center">
        <article className="w-full max-w-3xl px-6 pb-32 pt-8 md:pt-14" data-focus-prose="true">
          {/* Where this chapter sits */}
          <header data-focus-hide className="mb-10">
            <div className="flex items-center justify-between gap-3">
              <Link href={`/books/${bookSlug}`}
                className="group inline-flex min-w-0 items-center gap-1.5 text-sm font-medium text-muted transition-colors hover:text-primary">
                <ChevronLeft className="h-4 w-4 shrink-0 transition-transform group-hover:-translate-x-0.5" />
                <BookOpen className="h-4 w-4 shrink-0" />
                <span className="truncate">{bookTitle}</span>
              </Link>
              {bookModeHref && (
                <Link href={bookModeHref} title="Đọc từng trang, lật trang bằng phím ← → hoặc vuốt"
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-amber-500/10 px-3.5 text-[13px] font-semibold text-amber-700 ring-1 ring-amber-500/25 transition hover:bg-amber-500/15 dark:text-amber-300">
                  <BookOpenText className="h-4 w-4" />Đọc kiểu sách
                </Link>
              )}
            </div>
            <p className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
              <span className="font-semibold text-primary">Chương {index + 1}<span className="font-normal text-muted">/{total}</span></span>
              <span aria-hidden>·</span>
              <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{chapter.readTime} phút đọc</span>
              {done && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  <Check className="h-3 w-3" strokeWidth={3} />Đã đọc
                </span>
              )}
            </p>
            {/* Place in the book, one segment per chapter when there are few enough. */}
            {total > 1 && total <= 40 ? (
              <div aria-hidden className="mt-3 flex gap-1">
                {Array.from({ length: total }, (_, i) => (
                  <span key={i} className={`h-1 flex-1 rounded-full ${i < index ? 'bg-primary/40' : i === index ? 'bg-primary' : 'bg-ink/[0.08] dark:bg-white/10'}`} />
                ))}
              </div>
            ) : total > 1 ? (
              <div aria-hidden className="mt-3 h-1 overflow-hidden rounded-full bg-ink/[0.08] dark:bg-white/10">
                <div className="h-full rounded-full bg-primary" style={{ width: `${((index + 1) / total) * 100}%` }} />
              </div>
            ) : null}
          </header>

          <h1 className="mb-10 font-display text-3xl font-semibold leading-tight tracking-tight text-zinc-800 md:text-5xl dark:text-white">
            {chapter.title}
          </h1>

          {hasAccess && design ? (
            <div className="space-y-6">
              {design.pages.map((p, i) => (
                <DesignedPage key={p.id} page={p} label={`Trang ${i + 1}`}
                  className="mx-auto w-full max-w-[640px] rounded-2xl shadow-[0_18px_50px_-18px_rgba(0,0,0,0.35)] ring-1 ring-black/5" />
              ))}
            </div>
          ) : hasAccess ? (
            <div className="prose prose-slate max-w-none dark:prose-invert
              prose-headings:font-display prose-headings:font-semibold prose-headings:scroll-mt-28
              prose-p:text-lg prose-p:leading-relaxed prose-p:text-zinc-600 dark:prose-p:text-slate-400
              prose-pre:rounded-3xl prose-pre:border prose-pre:border-zinc-200 prose-pre:bg-zinc-50 dark:prose-pre:border-white/10 dark:prose-pre:bg-zinc-900
              prose-img:rounded-3xl prose-img:shadow-2xl
              selection:bg-primary/20 selection:text-primary">
              {chapter.content
                ? <MarkdownViewer content={chapter.content} className="article-flow" />
                : <p className="py-16 text-center text-muted">Tác giả chưa viết nội dung cho chương này.</p>}
            </div>
          ) : (
            <Locked audience={audience} signedIn={signedIn} bookSlug={bookSlug} />
          )}

          {/* The end of the chapter: read-progress counts once this comes into view. */}
          <div data-chapter-end aria-hidden />

          <nav data-focus-hide aria-label="Chuyển chương" className="mt-24 border-t border-line pt-10">
            {last && hasAccess && (
              <div className="mb-8 rounded-3xl bg-gradient-to-br from-primary/[0.08] to-sky-400/[0.06] px-6 py-8 text-center">
                <PartyPopper className="mx-auto h-8 w-8 text-primary" />
                <p className="mt-3 text-lg font-semibold tracking-tight text-ink">Bạn đã đọc tới chương cuối</p>
                <p className="mt-1 text-[15px] text-muted">Hết “{bookTitle}”. Xem lại mục lục, hoặc tìm thêm sách khác.</p>
                <div className="mt-5 flex flex-wrap justify-center gap-3">
                  <Link href={`/books/${bookSlug}`} className="ui-pill ui-pill-glass">Về trang sách</Link>
                  <Link href="/books" className="ui-pill ui-pill-primary">Sách khác</Link>
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              {prevChapter ? (
                <Link href={`/books/${bookSlug}/${prevChapter.slug}`}
                  className="group flex items-center gap-3 rounded-2xl border border-line px-4 py-4 transition hover:border-primary/40 hover:bg-primary/[0.03]">
                  <ChevronLeft className="h-5 w-5 shrink-0 text-muted transition-transform group-hover:-translate-x-0.5 group-hover:text-primary" />
                  <span className="min-w-0">
                    <span className="block text-xs text-muted">Chương trước · {index}</span>
                    <span className="block truncate text-[15px] font-semibold text-ink group-hover:text-primary">{prevChapter.title}</span>
                  </span>
                </Link>
              ) : <span className="hidden sm:block" />}

              {nextChapter && (
                <Link href={`/books/${bookSlug}/${nextChapter.slug}`}
                  className="group flex items-center justify-end gap-3 rounded-2xl bg-primary/[0.06] px-4 py-4 text-right ring-1 ring-primary/20 transition hover:bg-primary/[0.1] hover:ring-primary/40">
                  <span className="min-w-0">
                    <span className="block text-xs font-medium text-primary">Chương tiếp · {index + 2}</span>
                    <span className="block truncate text-[15px] font-semibold text-ink">{nextChapter.title}</span>
                  </span>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-white transition-transform group-hover:translate-x-0.5">
                    <ChevronRight className="h-5 w-5" />
                  </span>
                </Link>
              )}
            </div>
          </nav>
        </article>
      </div>
    </div>
  );
}
