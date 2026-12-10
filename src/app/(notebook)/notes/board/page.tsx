import type { Metadata } from 'next';
import { auth } from '@/auth';
import { notesLinks } from '@/features/notes/links';
import { notesHref } from '@/features/notes/host';
import { boardPageOf, getBoards } from '@/features/notes/server';
import NoteBoard from '@/features/notes/NoteBoard';
import LocalBoard from '@/features/notes/LocalBoard';

export const metadata: Metadata = { title: 'Bảng note' };

/** The first board; for someone using Sổ note anonymously, a board of their own kept in their browser. */
export default async function NoteBoardPage() {
  const [session, links] = await Promise.all([auth(), notesLinks()]);
  if (!session?.user?.id) return <LocalBoard list={notesHref(links.base, '/')} />;
  const [first] = await getBoards(session.user.id);
  const at = (await boardPageOf(session.user.id, first, ''))!;
  return <NoteBoard premium={session.user.notesPremium === true} base={links.base} board={first} {...at} />;
}
