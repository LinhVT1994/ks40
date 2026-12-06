import 'server-only';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { SITE_URL } from '@/lib/seo';
import { brainPath, isBrainHost } from '../lib/host';

/** Links for the Brain pages, right for the host serving them (brain.lenote.dev or lenote.dev/brain). */
export async function brainLinks() {
  const h = await headers();
  const onBrainHost = isBrainHost(h.get('host'));
  return { onBrainHost, href: (path = '/') => brainPath(onBrainHost, path) };
}

/**
 * Send a signed-out visitor to sign in, then back to `path`. With a shared cookie (AUTH_COOKIE_DOMAIN)
 * the Brain host uses the main site's sign-in; without one it signs in on its own host.
 */
export async function redirectToLogin(path: string): Promise<never> {
  const h = await headers();
  const host = h.get('host');
  if (isBrainHost(host) && process.env.AUTH_COOKIE_DOMAIN) {
    const proto = h.get('x-forwarded-proto')?.split(',')[0]?.trim() || (process.env.NODE_ENV === 'production' ? 'https' : 'http');
    const back = `${proto}://${host}${path}`;
    redirect(`${SITE_URL}/login?callbackUrl=${encodeURIComponent(back)}`);
  }
  redirect(`/login?callbackUrl=${encodeURIComponent(path)}`);
}
