import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { BookOpen, Check, ChevronRight, Clock, Layers, Lock, Star } from 'lucide-react';
import { getBookBySlugAction } from '@/features/member/actions/book';
import { getSiteFeatures } from '@/lib/features';
import { SITE_URL } from '@/lib/seo';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  if (!(await getSiteFeatures()).books) return {};
  const book = await getBookBySlugAction(slug);
  if (!book) return {};
  return {
    title: book.title,
    description: book.description ?? `${book.title}: sách ${book.totalChapters} chương trên Lenote.`,
    alternates: { canonical: `/books/${slug}` },
    openGraph: { title: book.title, url: `${SITE_URL}/books/${slug}`, ...(book.cover && { images: [book.cover] }) },
  };
}

/** Stable 0–5 tint for books without a cover (same palette as article thumbnails). */
function hueOf(key: string) {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return h % 6;
}

const AUDIENCE: Record<string, { label: string; locked: string } | undefined> = {
  MEMBERS: { label: 'Dành cho thành viên', locked: 'Đăng nhập để đọc toàn bộ cuốn sách.' },
  PREMIUM: { label: 'Premium', locked: 'Cuốn sách này dành cho thành viên Premium.' },
};

export default async function BookLandingPage({ params }: Props) {
  const { slug } = await params;

  // Books are off unless an admin turns them on in Cài đặt → Tính năng.
  if (!(await getSiteFeatures()).books) notFound();
  const book = await getBookBySlugAction(slug);
  if (!book) notFound();

  const { chapters, author } = book;
  const read = new Set(book.readChapterIds);
  const totalMinutes = chapters.reduce((n, c) => n + c.readTime, 0);
  const percent = book.totalChapters ? Math.round((book.readCount / book.totalChapters) * 100) : 0;
  const first = chapters[0];
  const resume = book.lastReadChapter;
  const audience = AUDIENCE[book.audience];
  const profileUrl = `/@${author.username ?? author.id}`;
  const updated = new Intl.DateTimeFormat('vi-VN', { day: 'numeric', month: 'numeric', year: 'numeric' }).format(book.updatedAt);

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 pb-16 md:px-8 animate-in fade-in duration-500">
      {/* Hero: cover + title, actions */}
      <section className="grid items-center gap-10 pt-10 md:grid-cols-[minmax(0,320px)_minmax(0,1fr)] md:gap-14 md:pt-16">
        <div className="mx-auto w-52 md:w-full">
          <div className="ui-glass-card relative aspect-[3/4] overflow-hidden rounded-[1.75rem] !shadow-[0_30px_60px_-30px_rgb(15_23_42/0.45)]">
            {book.cover ? (
              <Image src={book.cover} alt={book.title} fill priority unoptimized sizes="(max-width: 768px) 208px, 320px" className="object-cover" />
            ) : (
              <div className="ui-thumb-fallback !items-end !p-6" data-hue={hueOf(book.slug)}>
                <span className="flex flex-col gap-3 text-[1.375rem] leading-tight">
                  <BookOpen className="h-7 w-7 opacity-70" />
                  {book.title}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="min-w-0 text-center md:text-left">
          <nav aria-label="Đường dẫn" className="mb-4 flex items-center justify-center gap-1 text-sm text-muted md:justify-start">
            <Link href="/books" className="transition-colors hover:text-ink">Sách</Link>
            <ChevronRight className="h-3.5 w-3.5" />
            <span className="truncate">{book.totalChapters} chương</span>
          </nav>

          {audience && (
            <p className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-amber-600 dark:text-amber-400">
              {book.audience === 'PREMIUM' ? <Star className="h-3.5 w-3.5 fill-current" /> : <Lock className="h-3.5 w-3.5" />}
              {audience.label}
            </p>
          )}

          <h1 className="text-[clamp(2.25rem,5vw,3.5rem)] font-semibold leading-[1.05] tracking-[-0.035em] text-ink">{book.title}</h1>
          {book.description && <p className="mx-auto mt-5 max-w-xl text-[clamp(1.0625rem,1.6vw,1.25rem)] leading-[1.45] text-muted md:mx-0">{book.description}</p>}

          <div className="mt-7 flex flex-wrap items-center justify-center gap-x-5 gap-y-3 text-[15px] text-muted md:justify-start">
            <Link href={profileUrl} className="group inline-flex items-center gap-2">
              <span className="relative h-7 w-7 shrink-0 overflow-hidden rounded-full bg-ink/[0.06] ring-1 ring-black/[0.05]">
                {author.image
                  ? <Image src={author.image} alt="" fill unoptimized sizes="28px" className="object-cover" />
                  : <span className="flex h-full w-full items-center justify-center text-xs font-semibold">{author.name.slice(0, 1).toUpperCase()}</span>}
              </span>
              <span className="font-medium text-ink transition-colors group-hover:text-primary">{author.name}</span>
            </Link>
            <span className="inline-flex items-center gap-1.5"><Layers className="h-4 w-4" />{book.totalChapters} chương</span>
            <span className="inline-flex items-center gap-1.5"><Clock className="h-4 w-4" />{totalMinutes} phút đọc</span>
            <span>Cập nhật {updated}</span>
          </div>

          {book.readCount > 0 && (
            <div className="mx-auto mt-7 max-w-sm md:mx-0">
              <div className="mb-1.5 flex justify-between text-sm text-muted">
                <span>Đã đọc {book.readCount}/{book.totalChapters} chương</span>
                <span className="tabular-nums">{percent}%</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-ink/[0.08]" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${percent}%` }} />
              </div>
            </div>
          )}

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3 md:justify-start">
            {first ? (
              <Link href={`/books/${book.slug}/${(resume ?? first).slug}`} className="ui-pill ui-pill-primary">
                <BookOpen className="h-4 w-4" /> {resume ? 'Đọc tiếp' : 'Bắt đầu đọc'}
              </Link>
            ) : (
              <span className="text-[15px] text-muted">Sách chưa có chương nào.</span>
            )}
            <a href="#muc-luc" className="ui-pill ui-pill-glass">Xem mục lục</a>
          </div>
          {resume && <p className="mt-3 text-sm text-muted">Lần trước bạn đọc tới: {resume.title}</p>}
          {!book.canAccess && audience && <p className="mt-3 text-sm text-muted">{audience.locked} Các chương miễn phí vẫn đọc được.</p>}
        </div>
      </section>

      {/* Table of contents + author */}
      <div className="mt-20 grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section id="muc-luc" aria-labelledby="toc-heading" className="scroll-mt-28">
          <div className="ui-section-head">
            <h2 id="toc-heading">Mục lục</h2>
            <span className="text-sm text-muted">{book.totalChapters} chương · {totalMinutes} phút</span>
          </div>
          {chapters.length === 0 ? (
            <p className="text-[15px] text-muted">Tác giả đang viết những chương đầu tiên.</p>
          ) : (
            <ol className="ui-glass-card overflow-hidden rounded-3xl !p-0 hover:!translate-y-0">
              {chapters.map((c, i) => {
                const done = read.has(c.id);
                const locked = !book.canAccess && !c.isFree;
                return (
                  <li key={c.id} className={i > 0 ? 'border-t border-line' : undefined}>
                    <Link href={`/books/${book.slug}/${c.slug}`}
                      className="group flex items-center gap-4 px-5 py-4 transition-colors hover:bg-ink/[0.03] md:px-6">
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold tabular-nums ${done ? 'bg-brand text-white' : 'bg-ink/[0.05] text-muted dark:bg-white/[0.08]'}`}>
                        {done ? <Check className="h-4 w-4" /> : i + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[17px] font-medium tracking-tight text-ink transition-colors group-hover:text-primary">{c.title}</span>
                        <span className="mt-0.5 flex items-center gap-2 text-[13px] text-muted">
                          <span>{c.readTime} phút đọc</span>
                          {c.isFree && !book.canAccess && <span className="rounded-full bg-emerald-500/10 px-2 py-px text-xs font-medium text-emerald-600 dark:text-emerald-400">Miễn phí</span>}
                          {done && <span>Đã đọc</span>}
                        </span>
                      </span>
                      {locked
                        ? <Lock className="h-4 w-4 shrink-0 text-muted" aria-label="Cần mở khoá" />
                        : <ChevronRight className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />}
                    </Link>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <aside className="lg:sticky lg:top-28">
          <div className="ui-glass-card ui-author-card rounded-3xl">
            <Link href={profileUrl} className="absolute inset-0 z-[1] rounded-[inherit]" aria-label={`Hồ sơ của ${author.name}`} />
            <p className="mb-4 text-sm text-muted">Tác giả</p>
            <div className="flex items-center gap-3">
              <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-full bg-ink/[0.06] ring-1 ring-black/[0.05]">
                {author.image
                  ? <Image src={author.image} alt="" fill unoptimized sizes="56px" className="object-cover" />
                  : <span className="flex h-full w-full items-center justify-center text-lg font-semibold text-muted">{author.name.slice(0, 1).toUpperCase()}</span>}
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-[17px] font-semibold leading-tight tracking-tight text-ink">{author.name}</h2>
                {author.username && <p className="truncate text-sm text-muted">@{author.username}</p>}
              </div>
            </div>
            {author.bio && <p className="mt-4 text-[15px] leading-snug text-muted line-clamp-4">{author.bio}</p>}
            <p className="mt-4 text-sm font-medium text-primary">Xem hồ sơ ›</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
