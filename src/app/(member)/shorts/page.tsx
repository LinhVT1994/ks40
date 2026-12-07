import type { Metadata } from 'next';
import ShortsFeed from '@/features/shorts/components/ShortsFeed';
import { getShortsFeedAction, getShortsViewerAction } from '@/features/shorts/actions';

export const metadata: Metadata = {
  title: 'Shorts',
  description: 'Video ngắn tóm tắt bài viết trên Lenote: xem trong một phút, rồi đọc bài đầy đủ.',
  alternates: { canonical: '/shorts' },
};

export default async function ShortsPage() {
  const shorts = await getShortsFeedAction();
  const viewer = await getShortsViewerAction(shorts.map(s => s.author.id));
  return <ShortsFeed shorts={shorts} viewer={viewer} />;
}
