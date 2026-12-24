import { db } from '@/lib/db';
import { readUnsubscribeToken } from '@/features/notifications/server/unsubscribe';

/**
 * Turns broadcast emails off: from the button on /unsubscribe, or called by the mail app (one click). POST only, so
 * a mail scanner that opens every link does not unsubscribe anyone.
 */
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const userId = readUnsubscribeToken(form?.get('t') ?? new URL(request.url).searchParams.get('t'));
  if (!userId) return new Response('Invalid link', { status: 400 });
  // The account may be gone since: nothing left to turn off then.
  if (await db.user.findUnique({ where: { id: userId }, select: { id: true } })) {
    await db.notificationPrefs.upsert({ where: { userId }, create: { userId, emailNews: false }, update: { emailNews: false } });
  }
  if (form?.has('t')) return new Response(null, { status: 303, headers: { Location: '/unsubscribe?done=1' } });
  return new Response(null, { status: 200 });
}
