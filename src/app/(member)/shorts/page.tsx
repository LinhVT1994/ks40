import type { Metadata } from 'next';
import MemberContainer from '@/components/layout/MemberContainer';
import ShortsGrid from '@/features/shorts/components/ShortsGrid';
import { getShortsHighlightsAction, getShortsPageAction, getShortsTopicsAction } from '@/features/shorts/actions';

type Props = { searchParams: Promise<{ page?: string; topic?: string }> };

const topicOf = (t?: string) => (t && /^[\w-]{1,80}$/.test(t) ? t : null);

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const sp = await searchParams;
  const page = Number(sp.page) || 1;
  const topic = topicOf(sp.topic);
  const q = new URLSearchParams({ ...(topic ? { topic } : {}), ...(page > 1 ? { page: String(page) } : {}) }).toString();
  return {
    title: page > 1 ? `Shorts · Trang ${page}` : 'Shorts',
    description: 'Video ngắn tóm tắt bài viết trên Lenote: xem trong một phút, rồi đọc bài đầy đủ.',
    alternates: { canonical: q ? `/shorts?${q}` : '/shorts' },
  };
}

/** Every short as a grid, a page at a time, with a hero on the first page; a card opens /shorts/[id]. */
export default async function ShortsPage({ searchParams }: Props) {
  const sp = await searchParams;
  const topic = topicOf(sp.topic);
  const [list, topics] = await Promise.all([
    getShortsPageAction(Number(sp.page) || 1, { topic: topic ?? undefined }),
    getShortsTopicsAction(),
  ]);
  const highlights = list.page === 1 && !topic ? await getShortsHighlightsAction() : null;
  return (
    <MemberContainer>
      <ShortsGrid {...list} topics={topics} topic={topic} highlights={highlights} now={Date.now()} />
    </MemberContainer>
  );
}
