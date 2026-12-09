import type { Metadata } from 'next';
import { auth } from '@/auth';
import NotesShell from '@/features/notes/NotesShell';
import { getBoards, getNotebook, summarize } from '@/features/notes/server';
import { notesLinks, redirectToLogin } from '@/features/notes/links';

export const metadata: Metadata = {
  title: { absolute: 'Sổ note', template: '%s · Sổ note' },
  description: 'Sổ note: ghi chú, highlight và note dán của bạn, ở một chỗ.',
  robots: { index: false, follow: false },
};

/** Sổ note is an app of its own (notes.lenote.dev), as Brain is: its own frame, not the site's header and footer. */
export default async function NotebookLayout({ children }: { children: React.ReactNode }) {
  const [session, links] = await Promise.all([auth(), notesLinks()]);
  if (!session?.user?.id) await redirectToLogin('/');
  const user = session!.user!;
  const role = (user as { role?: string }).role;
  const [items, boards] = await Promise.all([getNotebook(user.id!), getBoards(user.id!)]);
  return (
    <NotesShell summary={summarize(items)} boards={boards} user={{ name: user.name, image: user.image }} base={links.base} site={links.site}
      canStick={role === 'PREMIUM' || role === 'ADMIN'}>
      {children}
    </NotesShell>
  );
}
