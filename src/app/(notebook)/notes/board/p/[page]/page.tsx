import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { auth } from '@/auth';
import { notesLinks, redirectToLogin } from '@/features/notes/links';
import { boardPageOf, getBoards } from '@/features/notes/server';
import NoteBoard from '@/features/notes/NoteBoard';

type Props = { params: Promise<{ page: string }> };

export const metadata: Metadata = { title: 'Bảng note' };

/** A further page of the first board: Premium's (Free keeps the first page), its notes kept. */
export default async function FirstBoardPage({ params }: Props) {
  const [{ page }, session, links] = await Promise.all([params, auth(), notesLinks()]);
  if (!session?.user?.id) await redirectToLogin(`/board/p/${page}`);
  const [first] = await getBoards(session!.user!.id!);
  const at = await boardPageOf(session!.user!.id!, first, page);
  if (!at || !page) notFound();
  const premium = session!.user!.notesPremium === true;
  return <NoteBoard premium={premium} locked={!premium} base={links.base} board={first} {...at} />;
}
