import React from 'react';
import type { Metadata } from 'next';
import { getGlossaryTermsAction, GlossaryTermSummary } from '@/features/admin/actions/glossary';
import { getTopicTreeAction } from '@/features/admin/actions/topic';
import { SITE_URL, ogCardUrl } from '@/lib/seo';
import GlossaryExplorer from '@/features/member/components/GlossaryExplorer';
import GlossaryTermCard from '@/features/member/components/GlossaryTermCard';
import GlossaryPagination from '@/features/member/components/GlossaryPagination';
import MemberContainer from '@/components/layout/MemberContainer';
import EmptyState from '@/components/shared/EmptyState';

export const metadata: Metadata = {
  title: 'Từ điển thuật ngữ công nghệ và kỹ thuật',
  description: 'Tra cứu thuật ngữ lập trình, AI, DevOps, BIM và kết cấu: định nghĩa ngắn gọn bằng tiếng Việt, ví dụ và bài viết liên quan.',
  keywords: ['thuật ngữ công nghệ', 'từ điển lập trình', 'thuật ngữ IT tiếng Việt', 'là gì', 'định nghĩa', 'thuật ngữ BIM'],
  alternates: { canonical: '/glossary' },
  openGraph: { title: 'Từ điển thuật ngữ trên Lenote', description: 'Thuật ngữ lập trình, AI, DevOps và BIM giải thích bằng tiếng Việt.', url: `${SITE_URL}/glossary`, images: [ogCardUrl({ title: 'Từ điển thuật ngữ', topic: 'Thuật ngữ', desc: 'Thuật ngữ lập trình, AI, DevOps và BIM giải thích bằng tiếng Việt.' })] },
};

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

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

  const grouped = terms.reduce<Record<string, GlossaryTermSummary[]>>((acc, t: GlossaryTermSummary) => {
    const first = t.term[0].toUpperCase();
    const key = ALPHABET.includes(first) ? first : '#';
    acc[key] = acc[key] ?? [];
    acc[key].push(t);
    return acc;
  }, {});

  const letters = Object.keys(grouped).sort((a, b) => a === '#' ? 1 : b === '#' ? -1 : a.localeCompare(b));

  return (
    <div className="min-h-screen transition-colors">
      <MemberContainer className="pb-0 pt-0">
        <GlossaryExplorer search={search} letter={letter} topics={topics} />
      </MemberContainer>
      <MemberContainer>
        <div className="max-w-4xl mx-auto pb-24 px-4">
          {terms.length === 0 ? (
            <EmptyState bare className="py-16" art="search" title="Không tìm thấy thuật ngữ nào" description="Thử từ khoá khác hoặc bỏ bớt bộ lọc." />
          ) : (
            <div className="space-y-16" data-glossary-list>
              {letters.map(letterKey => (
                <div key={letterKey} className="relative group/section">
                  <div className="flex items-center gap-6 mb-10 py-4 transition-colors">
                    <h2 className="text-5xl font-display font-medium text-primary">
                      {letterKey}
                    </h2>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-6 sm:gap-8">
                    {grouped[letterKey].map((t: GlossaryTermSummary, i: number) => (
                      <GlossaryTermCard
                        key={t.id}
                        term={t}
                        index={i}
                        currentSearch={search}
                        currentLetter={letter}
                      />
                    ))}
                  </div>
                </div>
              ))}

              <GlossaryPagination
                currentPage={currentPage}
                totalPages={totalPages}
                total={total}
              />
            </div>
          )}
        </div>
      </MemberContainer>
    </div>
  );
}



