import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { auth } from '@/auth';
import { notesLinks, redirectToLogin } from '@/features/notes/links';
import { boardPageOf, getBoards, getLaneCards } from '@/features/notes/server';
import LaneBoard from '@/features/notes/LaneBoard';
import NoteBoard from '@/features/notes/NoteBoard';
import { mayOpenBoard } from '@/features/notes/premium/plan';

type Props = { params: Promise<{ id: string; page: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ id }, session] = await Promise.all([params, auth()]);
  const board = session?.user?.id ? (await getBoards(session.user.id)).find(b => b.id === id) : null;
  return { title: board?.name ?? 'Bảng note' };
}

/** A further page of one of the member's boards. */
export default async function OwnBoardPage({ params }: Props) {
  const [{ id, page }, session, links] = await Promise.all([params, auth(), notesLinks()]);
  if (!session?.user?.id) await redirectToLogin(`/board/${id}/p/${page}`);
  const board = (await getBoards(session!.user!.id!)).find(b => b.id === id);
  if (!board || !page || board.kind === 'calendar') notFound();
  const at = await boardPageOf(session!.user!.id!, board, page);
  if (!at) notFound();
  // A board beyond the first is Premium's; one made while it was, its notes kept, opens on the way back to it.
  const premium = session!.user!.notesPremium === true;
  if (!mayOpenBoard(board.id, premium)) return <NoteBoard locked premium={false} base={links.base} board={board} {...at} />;
  if (board.kind === 'lanes') {
    return <LaneBoard key={at.page.path} board={board} cards={await getLaneCards(session!.user!.id!, board, at.page.path)} base={links.base} pages={at.pages} page={at.page} />;
  }
  return <NoteBoard premium={premium} base={links.base} board={board} {...at} />;
}
