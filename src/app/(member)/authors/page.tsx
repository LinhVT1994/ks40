import Link from 'next/link';
import Image from 'next/image';
import type { Metadata } from 'next';
import { Search } from 'lucide-react';
import { auth } from '@/auth';
import { SITE_URL, ogCardUrl } from '@/lib/seo';
import { AUTHOR_SORTS, getAuthors, type AuthorSort } from '@/features/member/server/authors';
import AuthorFollowButton from '@/features/member/components/AuthorFollowButton';
import EmptyState from '@/components/shared/EmptyState';

export const metadata: Metadata = {
  title: 'Cộng đồng kỹ sư viết về lập trình, AI và BIM',
  description: 'Cộng đồng Lenote: kỹ sư và lập trình viên viết về lập trình, AI, DevOps, BIM và kết cấu, chia sẻ công cụ cho nghề. Theo dõi để đọc bài mới của họ.',
  keywords: ['cộng đồng Lenote', 'cộng đồng kỹ sư Việt Nam', 'blogger công nghệ Việt Nam', 'kỹ sư viết blog', 'lập trình viên Việt Nam'],
  alternates: { canonical: '/authors' },
  openGraph: { title: 'Cộng đồng Lenote', description: 'Những người viết và chia sẻ công cụ trên Lenote.', url: `${SITE_URL}/authors`, images: [ogCardUrl({ title: 'Cộng đồng Lenote', topic: 'Cộng đồng', desc: 'Những người viết bài và chia sẻ công cụ cho kỹ sư.' })] },
};

const fmt = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(n));

export default async function AuthorsPage({ searchParams }: { searchParams: Promise<{ q?: string; sort?: string; page?: string }> }) {
  const [{ q = '', sort: rawSort, page: rawPage }, session] = await Promise.all([searchParams, auth()]);
  const sort: AuthorSort = AUTHOR_SORTS.some(s => s.id === rawSort) ? (rawSort as AuthorSort) : 'popular';
  const page = Number(rawPage) || 1;
  const viewerId = session?.user?.id;
  const { authors, total, pages } = await getAuthors({ q, sort, page, viewerId });
  const href = (o: { sort?: AuthorSort; page?: number }) => {
    const p = new URLSearchParams({ ...(q && { q }) });
    const s = o.sort ?? sort; if (s !== 'popular') p.set('sort', s);
    if (o.page && o.page > 1) p.set('page', String(o.page));
    const qs = p.toString();
    return qs ? `/authors?${qs}` : '/authors';
  };

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 pb-16 md:px-8 animate-in fade-in duration-500">
      <header className="ui-shop-head">
        <h1>Cộng đồng<span>.</span></h1>
        <p>Những người viết bài và chia sẻ công cụ trên Lenote. Theo dõi để thấy bài mới của họ ngay trên trang chủ.</p>
      </header>

      <div className="ui-shop-filters">
        <form action="/authors" className="ui-shop-search">
          {sort !== 'popular' && <input type="hidden" name="sort" value={sort} />}
          <Search className="pointer-events-none h-4 w-4 shrink-0 text-muted" />
          <input name="q" defaultValue={q} placeholder="Tìm theo tên hoặc @username" aria-label="Tìm thành viên"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-muted" />
        </form>
        <nav className="ui-segmented" aria-label="Sắp xếp">
          {AUTHOR_SORTS.map(s => (
            <Link key={s.id} href={href({ sort: s.id })} scroll={false} aria-current={sort === s.id ? 'page' : undefined}>{s.label}</Link>
          ))}
        </nav>
      </div>

      {authors.length === 0 ? (
        <EmptyState className="mt-10" art={q ? 'search' : 'people'}
          title={q ? `Không tìm thấy ai với “${q}”` : 'Cộng đồng đang hình thành'}
          description={q ? 'Thử tìm theo tên khác hoặc @username.' : 'Những người đăng bài hoặc bán công cụ sẽ xuất hiện ở đây.'}
          action={q ? <Link href="/authors" className="ui-link text-[15px]">Xem cả cộng đồng ›</Link> : undefined} />
      ) : (
        <>
          <p className="mt-10 mb-4 text-sm text-muted">{q ? `${total} kết quả cho “${q}”` : `${total} thành viên`}</p>
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {authors.map(a => {
              const url = `/@${a.username ?? a.id}`;
              return (
                <li key={a.id} className="ui-glass-card ui-author-card rounded-3xl">
                  {/* The whole card opens the profile; the follow button sits above the link. */}
                  <Link href={url} className="absolute inset-0 z-[1] rounded-[inherit]" aria-label={a.name} />
                  <div className="flex items-start gap-4">
                    <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-full bg-ink/[0.06] ring-1 ring-black/[0.05]">
                      {a.image
                        ? <Image src={a.image} alt="" fill unoptimized sizes="56px" className="object-cover" />
                        : <span className="flex h-full w-full items-center justify-center text-lg font-semibold text-muted">{a.name.slice(0, 1).toUpperCase()}</span>}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h2 className="truncate text-[17px] font-semibold leading-tight tracking-tight text-ink">{a.name}</h2>
                      {a.username && <p className="truncate text-sm text-muted">@{a.username}</p>}
                    </div>
                    {viewerId !== a.id && (
                      <div className="relative z-[2] shrink-0">
                        <AuthorFollowButton authorId={a.id} initialFollowing={a.isFollowing} signedIn={!!viewerId} />
                      </div>
                    )}
                  </div>

                  <p className="mt-3 min-h-[2.75rem] text-[15px] leading-snug text-muted line-clamp-2">{a.bio || 'Chưa có giới thiệu.'}</p>

                  {a.topics.length > 0 && (
                    <ul className="mt-3 flex flex-wrap gap-1.5">
                      {a.topics.map(t => <li key={t} className="rounded-full bg-ink/[0.05] px-2.5 py-0.5 text-xs text-ink/75 dark:bg-white/[0.08]">{t}</li>)}
                    </ul>
                  )}

                  <p className="mt-auto flex flex-wrap gap-x-3 pt-4 text-[13px] text-muted">
                    <span><strong className="font-semibold text-ink">{fmt(a.articles)}</strong> bài viết</span>
                    {a.products > 0 && <span><strong className="font-semibold text-ink">{fmt(a.products)}</strong> sản phẩm</span>}
                    <span><strong className="font-semibold text-ink">{fmt(a.followers)}</strong> người theo dõi</span>
                  </p>
                </li>
              );
            })}
          </ul>

          {pages > 1 && (
            <nav className="mt-10 flex items-center justify-center gap-3" aria-label="Trang">
              {page > 1 ? <Link href={href({ page: page - 1 })} className="ui-pill ui-pill-glass">‹ Trước</Link> : <span />}
              <span className="text-sm text-muted tabular-nums">Trang {Math.min(page, pages)} / {pages}</span>
              {page < pages ? <Link href={href({ page: page + 1 })} className="ui-pill ui-pill-glass">Sau ›</Link> : <span />}
            </nav>
          )}
        </>
      )}
    </div>
  );
}
