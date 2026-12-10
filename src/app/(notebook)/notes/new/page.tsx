import type { Metadata } from 'next';
import { auth } from '@/auth';
import { notesLinks, signinHref } from '@/features/notes/links';
import { getBoards } from '@/features/notes/server';
import { getLooseNoteAction } from '@/features/notes/actions';
import NewNote from '@/features/notes/NewNote';

export const metadata: Metadata = { title: 'Note mới' };

/**
 * Note mới: write a note on a big sheet, or change one written so (?id=). Anyone may: a guest's is kept in their
 * browser, a member's in their notebook, and with boards (Premium) it can go on one (?board= picks which).
 */
export default async function NewNotePage({ searchParams }: { searchParams: Promise<{ board?: string; id?: string }> }) {
  const [session, links, { board, id }] = await Promise.all([auth(), notesLinks(), searchParams]);
  const login = await signinHref(id ? `/new?id=${encodeURIComponent(id)}` : '/new');
  const userId = session?.user?.id;
  if (!userId) return <NewNote guest boards={[]} base={links.base} login={login} editId={id} />;
  const role = (session!.user as { role?: string }).role;
  const [boards, editing] = await Promise.all([
    role === 'PREMIUM' || role === 'ADMIN' ? getBoards(userId) : [],
    id && !id.startsWith('local-') ? getLooseNoteAction(id) : null,
  ]);
  return <NewNote boards={boards} base={links.base} board={board} login={login} editing={editing} editId={id} key={id ?? 'new'} />;
}
