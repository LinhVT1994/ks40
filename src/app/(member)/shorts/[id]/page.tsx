import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import ShortsFeed from '@/features/shorts/components/ShortsFeed';
import { getPublishedShortAction, getShortsFeedAction, getShortsViewerAction } from '@/features/shorts/actions';
import { shortPoster } from '@/features/shorts/media';

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const short = await getPublishedShortAction(id);
  if (!short) return { title: 'Short không tồn tại' };
  const description = short.caption ?? (short.article ? `Tóm tắt bài "${short.article.title}" trên Lenote.` : undefined);
  const image = shortPoster(short);
  const images = image ? [image] : undefined;
  return {
    title: short.title,
    description,
    alternates: { canonical: `/shorts/${short.id}` },
    openGraph: { title: short.title, description, type: 'video.other', images },
    twitter: { card: 'summary_large_image', title: short.title, description, images },
  };
}

/** A shared short: it plays first, then the rest of the feed follows. */
export default async function ShortPage({ params }: Props) {
  const { id } = await params;
  const shorts = await getShortsFeedAction({ first: id });
  if (shorts[0]?.id !== id) notFound();
  const viewer = await getShortsViewerAction(shorts.map(s => s.author.id));
  return <ShortsFeed shorts={shorts} viewer={viewer} />;
}
