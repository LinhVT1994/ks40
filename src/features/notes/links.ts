import 'server-only';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { SITE_URL } from '@/lib/seo';
import { isNotesHost, notesBase, notesHref } from './host';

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
 * Lenote's sign-in, the one login of every Lenote app, to come back to `path` (a notebook path, "/" or "/board").
 * With a shared cookie (AUTH_COOKIE_DOMAIN) the notes host uses the site's sign-in, whose Google sign-in is set up
 * for the site's address; without one it signs in on its own host.
 */
export async function loginHref(path = '/'): Promise<string> {
  const h = await headers();
  const host = h.get('host');
  if (isNotesHost(host)) {
    if (process.env.AUTH_COOKIE_DOMAIN) {
      const proto = h.get('x-forwarded-proto')?.split(',')[0]?.trim() || (process.env.NODE_ENV === 'production' ? 'https' : 'http');
      return `${SITE_URL}/login?callbackUrl=${encodeURIComponent(`${proto}://${host}${path}`)}`;
    }
    return `/login?callbackUrl=${encodeURIComponent(path)}`;
  }
  return `/login?callbackUrl=${encodeURIComponent(path === '/' ? '/notes' : `/notes${path}`)}`;
}

/** A notebook path to come back to after signing in: one of its own, never another site's. */
export const safeNext = (v: unknown) => (typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') && !v.includes('\\') ? v.slice(0, 300) : '/');

/** Sổ note's own sign-in page (which leads to Lenote's), to come back to `path`. */
export async function signinHref(path = '/'): Promise<string> {
  const { base } = await notesLinks();
  return notesHref(base, path === '/' ? '/signin' : `/signin?next=${encodeURIComponent(path)}`);
}

/** Send a signed-out visitor to sign in, then back to `path`. */
export async function redirectToLogin(path = '/'): Promise<never> {
  redirect(await signinHref(path));
}
