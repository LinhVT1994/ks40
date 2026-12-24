import 'server-only';

import { db } from '@/lib/db';
import { sendBroadcast } from '@/lib/email';
import { broadcastEmail, type Broadcast } from '../lib/emails';
import { personalize, type Person } from '../lib/personalize';
import { clickUrl } from './email-clicks';
import { emailCards } from './link-cards';
import { unsubscribeUrls } from './unsubscribe';

/** The email with its link cards, ready to show or send. */
export const composeBroadcast = async (input: Broadcast) => broadcastEmail({ ...input, subject: input.subject.trim() }, await emailCards(input.content));

/** What is missing before it can be sent, or null. */
export function broadcastProblem({ subject, content }: Broadcast): string | null {
  if (!subject?.trim()) return 'Cần có tiêu đề.';
  if (!content?.trim()) return 'Cần có nội dung.';
  return null;
}

/** To the admin alone, to see it in a real inbox first. */
export async function sendTestBroadcast(admin: { id: string; email?: string | null }, input: Broadcast): Promise<{ success: true; to: string } | { success: false; error: string }> {
  const error = broadcastProblem(input);
  if (error) return { success: false, error };
  if (!admin.email) return { success: false, error: 'Tài khoản của bạn chưa có email.' };
  const me = await db.user.findUnique({ where: { id: admin.id }, select: { name: true, username: true } });
  const email = personalize(await composeBroadcast(input), { ...me, email: admin.email });
  const { sent } = await sendBroadcast([{ address: admin.email, ...unsubscribeUrls(admin.id) }], () => email);
  return sent ? { success: true, to: admin.email } : { success: false, error: 'Không gửi được email thử.' };
}

/**
 * Sends to these members and keeps it in the history: the email as written, who it went to, and (as they come) their
 * clicks. The list is written down first, so a send that stops midway still shows who was left.
 */
export async function sendCampaign(
  adminId: string, input: Broadcast, everyone: boolean, users: ({ id: string; email: string } & Person)[],
): Promise<{ campaignId: string; sent: number; failed: number }> {
  const email = await composeBroadcast(input);
  const campaign = await db.emailCampaign.create({
    data: {
      subject: input.subject.trim(), content: input.content, ctaLabel: input.ctaLabel?.trim() || null, ctaUrl: input.ctaUrl?.trim() || null,
      everyone, sentById: adminId,
    },
    select: { id: true },
  });
  const rows = await db.emailDelivery.createManyAndReturn({ data: users.map(u => ({ campaignId: campaign.id, userId: u.id })), select: { id: true, userId: true } });
  const deliveryOf = new Map(rows.map(r => [r.userId, r.id]));
  const to = users.map(u => ({ address: u.email, person: u, deliveryId: deliveryOf.get(u.id)!, ...unsubscribeUrls(u.id) }));
  const result = await sendBroadcast(
    to,
    r => personalize(email, r.person, url => clickUrl(r.deliveryId, url)),
    (batch, ok) => db.emailDelivery.updateMany({ where: { id: { in: batch.map(r => r.deliveryId) } }, data: { status: ok ? 'SENT' : 'FAILED' } }),
  );
  return { campaignId: campaign.id, ...result };
}
