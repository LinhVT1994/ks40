import { auth } from '@/auth';
import { notesHref } from '@/features/notes/host';
import { notesLinks, signinHref } from '@/features/notes/links';
import WelcomePage, { notesLandingMetadata } from '@/features/notes/landing/WelcomePage';

/*
 * Sổ note's landing page on its own host: the home of a visitor who is not signed in (next.config's notesHostRewrites
 * send "/" here without a session cookie). Its canonical address is lenote.dev/ghi-chu.
 */

export const metadata = notesLandingMetadata();

export default async function NotesWelcome() {
  const [session, links, login] = await Promise.all([auth(), notesLinks(), signinHref('/')]);
  const signedIn = !!session?.user?.id;
  return (
    <WelcomePage links={{
      signedIn, login, site: links.site,
      start: notesHref(links.base, signedIn ? '/' : '/welcome'),
      board: notesHref(links.base, '/board'),
      premium: notesHref(links.base, '/premium'),
    }} />
  );
}
