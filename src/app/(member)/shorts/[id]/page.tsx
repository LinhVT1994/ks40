import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import MemberContainer from '@/components/layout/MemberContainer';
import ShortWatch from '@/features/shorts/components/ShortWatch';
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

/** One short, with what it is beside it and the shorts that come after it (newest first, then round again). */
export default async function ShortPage({ params }: Props) {
  const { id } = await params;
  const list = await getShortsFeedAction({ first: id, take: 60 });
  const short = list[0];
  if (short?.id !== id) notFound();
  // Where it sits among the newest shorts: list[0] is this one, the rest are in order, newest first.
  const rest = list.slice(1);
  const order = await getShortsFeedAction({ take: 60 });
  const at = order.findIndex(x => x.id === id);
  const prev = at > 0 ? order[at - 1].id : null;
  const next = at >= 0 ? order[at + 1]?.id ?? null : rest[0]?.id ?? null;
  const after = at >= 0 ? [...order.slice(at + 1), ...order.slice(0, at)] : rest;
  const upNext = after.slice(0, 10);
  const viewer = await getShortsViewerAction([short.author.id]);
  return (
    <MemberContainer>
      <ShortWatch short={short} prev={prev} next={next} upNext={upNext} viewer={viewer} />
    </MemberContainer>
  );
}
