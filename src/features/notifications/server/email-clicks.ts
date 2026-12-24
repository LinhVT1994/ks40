import 'server-only';

import { createHmac, timingSafeEqual } from 'node:crypto';
import { db } from '@/lib/db';
import { SITE_URL } from '@/lib/seo';

/*
 * Links in a broadcast go through /api/email/click, which notes who opened which one and sends them on. The address
 * is signed together with the delivery (AUTH_SECRET, under a prefix of its own): the route only ever leads to links
 * that were in an email of ours, never to one somebody made up.
 */
const secret = () => {
  const s = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!s) throw new Error('AUTH_SECRET is not set');
  return s;
};
const sign = (deliveryId: string, u: string) => createHmac('sha256', secret()).update(`lenote-email-click.${deliveryId}.${u}`).digest('base64url');

export function clickUrl(deliveryId: string, url: string): string {
  const u = Buffer.from(url).toString('base64url');
  return `${SITE_URL}/api/email/click?d=${encodeURIComponent(deliveryId)}&u=${u}&s=${sign(deliveryId, u)}`;
}

/** Whose link it is and where it leads, or null when it was altered. */
export function readClick(q: URLSearchParams): { deliveryId: string; url: string } | null {
  const d = q.get('d'), u = q.get('u'), s = q.get('s');
  if (!d || !u || !s || d.length > 64 || u.length > 8000) return null;
  const given = Buffer.from(s), right = Buffer.from(sign(d, u));
  if (given.length !== right.length || !timingSafeEqual(given, right)) return null;
  const url = Buffer.from(u, 'base64url').toString('utf8');
  return /^https?:\/\//i.test(url) && URL.canParse(url) ? { deliveryId: d, url } : null;
}

/** Counts a click. The account, or the campaign, may be gone since: then there is nothing to count. */
export async function recordClick({ deliveryId, url }: { deliveryId: string; url: string }) {
  if (!(await db.emailDelivery.findUnique({ where: { id: deliveryId }, select: { id: true } }))) return;
  await db.emailClick.upsert({
    where: { deliveryId_url: { deliveryId, url } },
    create: { deliveryId, url },
    update: { count: { increment: 1 }, lastAt: new Date() },
  });
}
