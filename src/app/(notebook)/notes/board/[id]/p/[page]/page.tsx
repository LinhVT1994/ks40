import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { auth } from '@/auth';
import { notesLinks, redirectToLogin } from '@/features/notes/links';
import { boardPageOf, getBoards, getLaneCards } from '@/features/notes/server';
import LaneBoard from '@/features/notes/LaneBoard';
import NoteBoard from '@/features/notes/NoteBoard';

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
  const role = (session!.user as { role?: string }).role;
  if (board.kind === 'lanes' && (role === 'PREMIUM' || role === 'ADMIN')) {
    return <LaneBoard key={at.page.path} board={board} cards={await getLaneCards(session!.user!.id!, board, at.page.path)} base={links.base} pages={at.pages} page={at.page} />;
  }
  return <NoteBoard canStick={role === 'PREMIUM' || role === 'ADMIN'} base={links.base} board={board} {...at} />;
}
