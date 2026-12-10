import { auth } from '@/auth';
import { NOTES_PREFIX, notesHref, notesOrigin } from '@/features/notes/host';
import WelcomePage, { NOTES_LANDING_PATH, notesLandingMetadata } from '@/features/notes/landing/WelcomePage';

/*
 * lenote.dev/ghi-chu: Sổ note's landing page on the site's own domain, served here (not sent to notes.lenote.dev) so
 * search engines find it with the rest of Lenote. Its buttons lead into the notebook, on its own host when it has one.
 */

export const metadata = notesLandingMetadata();

export default async function GhiChu() {
  const session = await auth();
  const signedIn = !!session?.user?.id;
  const base = notesOrigin() ?? NOTES_PREFIX;
  return (
    <WelcomePage links={{
      signedIn, site: '',
      login: notesHref(base, '/signin'),
      start: signedIn ? notesHref(base, '/') : NOTES_LANDING_PATH,
      board: notesHref(base, '/board'),
      premium: notesHref(base, '/premium'),
    }} />
  );
}
