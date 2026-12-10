import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { auth } from '@/auth';
import NotesShell from '@/features/notes/NotesShell';
import { getBoards, getNotebook, laySampleBoard, summarize } from '@/features/notes/server';
import { notesLinks, signinHref } from '@/features/notes/links';
import { NOTES_SIDEBAR_COOKIE } from '@/features/notes/lib';

export const metadata: Metadata = {
  title: { absolute: 'Sổ note', template: '%s · Sổ note' },
  description: 'Sổ note: ghi chú, highlight và note dán của bạn, ở một chỗ.',
  robots: { index: false, follow: false },
};

/**
 * Sổ note is an app of its own (notes.lenote.dev), as Brain is: its own frame, not the site's header and footer.
 * A guest gets it too, with notes kept in their browser (localNotes), and the same sidebar.
 */
export default async function NotebookLayout({ children }: { children: React.ReactNode }) {
  const [session, links, jar, login] = await Promise.all([auth(), notesLinks(), cookies(), signinHref('/')]);
  const user = session?.user;
  if (!user?.id) {
    return (
      <NotesShell summary={summarize([])} boards={[]} user={null} login={login} base={links.base} site={links.site} canStick={false}
        folded={jar.get(NOTES_SIDEBAR_COOKIE)?.value === 'folded'}>
        {children}
      </NotesShell>
    );
  }
  const role = (user as { role?: string }).role;
  const canStick = role === 'PREMIUM' || role === 'ADMIN';
  // The first time, a sample on their first board (once: thrown away, it stays away). Before the counts, so they hold it.
  if (canStick) await laySampleBoard(user.id).catch(e => console.error('Sổ note: no sample board', e));
  const [items, boards] = await Promise.all([getNotebook(user.id), getBoards(user.id)]);
  return (
    <NotesShell summary={summarize(items)} boards={boards} user={{ name: user.name, image: user.image }} login={login} base={links.base} site={links.site}
      canStick={canStick} folded={jar.get(NOTES_SIDEBAR_COOKIE)?.value === 'folded'}>
      {children}
    </NotesShell>
  );
}
