import { Suspense } from 'react';
import { auth } from '@/auth';
import { dailyReview, getBoards, getNotebook } from '@/features/notes/server';
import { notesLinks, redirectToLogin } from '@/features/notes/links';
import Notebook from '@/features/notes/Notebook';

export default async function NotesPage() {
  const [session, links] = await Promise.all([auth(), notesLinks()]);
  if (!session?.user?.id) await redirectToLogin('/');
  const userId = session!.user!.id!;
  const role = (session!.user as { role?: string }).role;
  const canStick = role === 'PREMIUM' || role === 'ADMIN';
  const [items, boards] = await Promise.all([getNotebook(userId), canStick ? getBoards(userId) : []]);
  return (
    <Suspense>
      <Notebook items={items} review={dailyReview(items, userId)} boards={boards} base={links.base} site={links.site} />
    </Suspense>
  );
}
