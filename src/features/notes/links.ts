import 'server-only';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { SITE_URL } from '@/lib/seo';
import { isNotesHost, notesBase } from './host';

/**
 * Links for Sổ note, right for the host serving it: `base` starts the notebook's own links ("" on notes.lenote.dev,
 * "/notes" on the site), `site` the Lenote site's (its origin on the notes host, "" on the site itself).
 */
export async function notesLinks() {
  const h = await headers();
  const onNotesHost = isNotesHost(h.get('host'));
  return { onNotesHost, base: notesBase(onNotesHost), site: onNotesHost ? SITE_URL.replace(/\/+$/, '') : '' };
}

/**
 * Send a signed-out visitor to sign in, then back to `path` (a notebook path, "/" or "/board"). With a shared cookie
 * (AUTH_COOKIE_DOMAIN) the notes host uses the site's sign-in; without one it signs in on its own host.
 */
export async function redirectToLogin(path = '/'): Promise<never> {
  const h = await headers();
  const host = h.get('host');
  if (isNotesHost(host)) {
    if (process.env.AUTH_COOKIE_DOMAIN) {
      const proto = h.get('x-forwarded-proto')?.split(',')[0]?.trim() || (process.env.NODE_ENV === 'production' ? 'https' : 'http');
      redirect(`${SITE_URL}/login?callbackUrl=${encodeURIComponent(`${proto}://${host}${path}`)}`);
    }
    redirect(`/login?callbackUrl=${encodeURIComponent(path)}`);
  }
  redirect(`/login?callbackUrl=${encodeURIComponent(path === '/' ? '/notes' : `/notes${path}`)}`);
}
