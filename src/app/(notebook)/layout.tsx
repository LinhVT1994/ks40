import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { auth } from '@/auth';
import NotesShell from '@/features/notes/NotesShell';
import { getBoards, getNotebook, laySampleBoard, summarize } from '@/features/notes/server';
import { notesLinks, signinHref } from '@/features/notes/links';
import { NOTES_SIDEBAR_COOKIE } from '@/features/notes/lib';
import { getNotesPlan } from '@/features/notes/premium/server';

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
  // Every member has their first board (a guest has one, in their browser); more boards are Sổ note Premium's. The
  // first time, a sample on the first board (once: thrown away, it stays away). Before the counts, so they hold it.
  await laySampleBoard(user.id).catch(e => console.error('Sổ note: no sample board', e));
  const [items, boards, plan] = await Promise.all([getNotebook(user.id), getBoards(user.id), getNotesPlan(user.id)]);
  return (
    <NotesShell summary={summarize(items)} boards={boards} user={{ name: user.name, image: user.image }} login={login} base={links.base} site={links.site}
      canStick plan={{ premium: plan.premium, until: plan.until }} folded={jar.get(NOTES_SIDEBAR_COOKIE)?.value === 'folded'}>
      {children}
    </NotesShell>
  );
}
