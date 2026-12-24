import 'server-only';

import { createHmac, timingSafeEqual } from 'node:crypto';
import { SITE_URL } from '@/lib/seo';

/*
 * The "Hủy nhận" link in broadcast emails: works without signing in, so it carries the user's id signed with
 * AUTH_SECRET under a prefix of its own. It can do one thing, turn these emails off, and does not expire.
 */
const secret = () => {
  const s = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!s) throw new Error('AUTH_SECRET is not set');
  return s;
};
const sign = (userId: string) => createHmac('sha256', secret()).update(`lenote-unsubscribe.${userId}`).digest('base64url');

export const unsubscribeToken = (userId: string) => `${userId}.${sign(userId)}`;

/** The user a link belongs to, or null when it was altered. */
export function readUnsubscribeToken(token: unknown): string | null {
  if (typeof token !== 'string' || token.length > 200) return null;
  const dot = token.lastIndexOf('.');
  if (dot < 1) return null;
  const userId = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1));
  const right = Buffer.from(sign(userId));
  return given.length === right.length && timingSafeEqual(given, right) ? userId : null;
}

/** The page a person opens, and the address a mail app calls by itself (RFC 8058). */
export function unsubscribeUrls(userId: string) {
  const t = encodeURIComponent(unsubscribeToken(userId));
  return { unsubscribeUrl: `${SITE_URL}/unsubscribe?t=${t}`, oneClickUrl: `${SITE_URL}/api/email/unsubscribe?t=${t}` };
}
