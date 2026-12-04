import React from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { getGlossaryTermsAction, GlossaryTermSummary } from '@/features/admin/actions/glossary';
import { getTopicTreeAction } from '@/features/admin/actions/topic';
import { SITE_URL, ogCardUrl } from '@/lib/seo';
import GlossaryExplorer from '@/features/member/components/GlossaryExplorer';
import GlossaryTermCard from '@/features/member/components/GlossaryTermCard';
import EmptyState from '@/components/shared/EmptyState';

export const metadata: Metadata = {
  title: 'Từ điển thuật ngữ công nghệ và kỹ thuật',
  description: 'Tra cứu thuật ngữ lập trình, AI, DevOps, BIM và kết cấu: định nghĩa ngắn gọn bằng tiếng Việt, ví dụ và bài viết liên quan.',
  keywords: ['thuật ngữ công nghệ', 'từ điển lập trình', 'thuật ngữ IT tiếng Việt', 'là gì', 'định nghĩa', 'thuật ngữ BIM'],
  alternates: { canonical: '/glossary' },
  openGraph: { title: 'Từ điển thuật ngữ trên Lenote', description: 'Thuật ngữ lập trình, AI, DevOps và BIM giải thích bằng tiếng Việt.', url: `${SITE_URL}/glossary`, images: [ogCardUrl({ title: 'Từ điển thuật ngữ', topic: 'Thuật ngữ', desc: 'Thuật ngữ lập trình, AI, DevOps và BIM giải thích bằng tiếng Việt.' })] },
};

export default async function GlossaryPage({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; letter?: string; page?: string }>;
}) {
  const params = await searchParams;
  const search = params.search || '';
  const letter = params.letter || '';

  const currentPage = Number(params.page) || 1;
  const limit = 24;

  const [{ terms, total, totalPages }, topics] = await Promise.all([
    getGlossaryTermsAction({
      search,
      letter,
      page: currentPage,
      limit,
    }),
    getTopicTreeAction()
  ]);

  const href = (page: number) => {
    const p = new URLSearchParams();
    if (search) p.set('search', search);
    if (letter) p.set('letter', letter);
    if (page > 1) p.set('page', String(page));
    const qs = p.toString();
    return qs ? `/glossary?${qs}` : '/glossary';
  };

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 pb-16 md:px-8 animate-in fade-in duration-500">
      <GlossaryExplorer search={search} letter={letter} topics={topics} />

      {terms.length === 0 ? (
        <EmptyState className="mt-10" art="search" title="Không tìm thấy thuật ngữ nào" description="Thử từ khoá khác hoặc bỏ bớt bộ lọc."
          action={search || letter ? <Link href="/glossary" className="ui-link text-[15px]">Xem tất cả thuật ngữ ›</Link> : undefined} />
      ) : (
        <div data-glossary-list>
          <p className="mt-16 mb-6 text-sm text-muted">
            {search ? `${total} kết quả cho “${search}”` : letter ? `${total} thuật ngữ bắt đầu bằng ${letter}` : `${total} thuật ngữ`}
          </p>
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {terms.map((t: GlossaryTermSummary, i: number) => (
              <GlossaryTermCard key={t.id} term={t} index={i} currentSearch={search} currentLetter={letter} />
            ))}
          </ul>

          {totalPages > 1 && (
            <nav className="mt-10 flex items-center justify-center gap-3" aria-label="Trang">
              {currentPage > 1 ? <Link href={href(currentPage - 1)} className="ui-pill ui-pill-glass">‹ Trước</Link> : <span />}
              <span className="text-sm text-muted tabular-nums">Trang {Math.min(currentPage, totalPages)} / {totalPages}</span>
              {currentPage < totalPages ? <Link href={href(currentPage + 1)} className="ui-pill ui-pill-glass">Sau ›</Link> : <span />}
            </nav>
          )}
        </div>
      )}
    </div>
  );
}
