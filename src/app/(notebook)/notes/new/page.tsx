import type { Metadata } from 'next';
import { auth } from '@/auth';
import { notesLinks, signinHref } from '@/features/notes/links';
import { getBoards } from '@/features/notes/server';
import { getLooseNoteAction } from '@/features/notes/actions';
import NewNote from '@/features/notes/NewNote';
import { mayOpenBoard } from '@/features/notes/premium/plan';

export const metadata: Metadata = { title: 'Note mới' };

/**
 * Note mới: write a note on a big sheet, or change one written so (?id=). Anyone may: a guest's is kept in their
 * browser, a member's in their notebook, or on one of their boards (?board= picks which; Free has its first).
 */
export default async function NewNotePage({ searchParams }: { searchParams: Promise<{ board?: string; id?: string }> }) {
  const [session, links, { board, id }] = await Promise.all([auth(), notesLinks(), searchParams]);
  const login = await signinHref(id ? `/new?id=${encodeURIComponent(id)}` : '/new');
  const userId = session?.user?.id;
  if (!userId) return <NewNote guest boards={[]} base={links.base} login={login} editId={id} />;
  const premium = session!.user!.notesPremium === true;
  const [boards, editing] = await Promise.all([
    getBoards(userId).then(bs => bs.filter(b => mayOpenBoard(b.id, premium))),
    id && !id.startsWith('local-') ? getLooseNoteAction(id) : null,
  ]);
  return <NewNote boards={boards} base={links.base} board={board} login={login} editing={editing} editId={id} key={id ?? 'new'} />;
}
