import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { auth } from '@/auth';
import { notesLinks, redirectToLogin } from '@/features/notes/links';
import { getBoards, getLaneCards } from '@/features/notes/server';
import LaneBoard from '@/features/notes/LaneBoard';
import NoteBoard from '@/features/notes/NoteBoard';

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ id }, session] = await Promise.all([params, auth()]);
  const board = session?.user?.id ? (await getBoards(session.user.id)).find(b => b.id === id) : null;
  return { title: board?.name ?? 'Bảng note' };
}

/** One of the member's own boards. */
export default async function OwnBoardPage({ params }: Props) {
  const [{ id }, session, links] = await Promise.all([params, auth(), notesLinks()]);
  if (!session?.user?.id) await redirectToLogin(`/board/${id}`);
  const board = (await getBoards(session!.user!.id!)).find(b => b.id === id);
  if (!board) notFound();
  const role = (session!.user as { role?: string }).role;
  const canStick = role === 'PREMIUM' || role === 'ADMIN';
  if (canStick && board.kind === 'lanes') {
    return <LaneBoard board={board} cards={await getLaneCards(session!.user!.id!, board)} base={links.base} />;
  }
  return <NoteBoard canStick={canStick} base={links.base} board={board} />;
}
