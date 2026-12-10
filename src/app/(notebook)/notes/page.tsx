import { Suspense } from 'react';
import { auth } from '@/auth';
import { dailyReview, getBoards, getNotebook } from '@/features/notes/server';
import { notesLinks, signinHref } from '@/features/notes/links';
import Notebook from '@/features/notes/Notebook';

/** The notebook's list: the member's notes, or a guest's, kept in their browser. */
export default async function NotesPage() {
  const [session, links, login] = await Promise.all([auth(), notesLinks(), signinHref('/')]);
  const userId = session?.user?.id;
  if (!userId) {
    return <Suspense><Notebook guest items={[]} review={[]} boards={[]} base={links.base} site={links.site} login={login} /></Suspense>;
  }
  const role = (session!.user as { role?: string }).role;
  const canStick = role === 'PREMIUM' || role === 'ADMIN';
  const [items, boards] = await Promise.all([getNotebook(userId), canStick ? getBoards(userId) : []]);
  return (
    <Suspense>
      <Notebook items={items} review={dailyReview(items, userId)} boards={boards} base={links.base} site={links.site} login={login} />
    </Suspense>
  );
}
