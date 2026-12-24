'use server';

import { auth } from '@/auth';
import { db } from '@/lib/db';
import { SITE_URL } from '@/lib/seo';
import { consultationEmailHtml } from '@/lib/email';
import type { Broadcast } from '@/features/notifications/lib/emails';
import { personalize } from '@/features/notifications/lib/personalize';
import { broadcastProblem, composeBroadcast, sendCampaign, sendTestBroadcast } from '@/features/notifications/server/broadcast';

/** Everyone, or the people chosen. */
export type BroadcastAudience = { all: true } | { userIds: string[] };
type Result<T> = ({ success: true } & T) | { success: false; error: string };

async function requireAdmin() {
  const user = (await auth())?.user as { id?: string; role?: string; name?: string | null; username?: string | null; email?: string | null } | undefined;
  if (!user?.id || user.role !== 'ADMIN') throw new Error('Unauthorized');
  return { id: user.id, name: user.name, username: user.username, email: user.email };
}

/** Active accounts that have not turned these emails off. */
const receives = (audience: BroadcastAudience) => ({
  status: 'ACTIVE' as const,
  OR: [{ notificationPrefs: null }, { notificationPrefs: { emailNews: true } }],
  ...('userIds' in audience ? { id: { in: audience.userIds } } : {}),
});

/** The email as it will arrive to the admin (their own name in it), with the site's pictures taken from the server it is previewed on. */
export async function previewBroadcastAction(input: Broadcast): Promise<string> {
  const admin = await requireAdmin();
  return consultationEmailHtml({
    ...personalize(await composeBroadcast({ ...input, subject: input.subject.trim() || 'Tiêu đề email', content: input.content.trim() || 'Nội dung sẽ hiện ở đây.' }), admin),
    footerLink: { label: 'Hủy nhận email này', url: '#' },
  }).replaceAll(`src="${SITE_URL}/`, 'src="/');
}

export async function countBroadcastAction(audience: BroadcastAudience): Promise<number> {
  await requireAdmin();
  return db.user.count({ where: receives(audience) });
}

/** To the admin alone, to see it in a real inbox first. */
export async function testBroadcastAction(input: Broadcast): Promise<Result<{ to: string }>> {
  return sendTestBroadcast(await requireAdmin(), input);
}

export async function sendBroadcastAction(input: Broadcast, audience: BroadcastAudience): Promise<Result<{ sent: number; failed: number }>> {
  const admin = await requireAdmin();
  const error = broadcastProblem(input);
  if (error) return { success: false, error };
  const users = await db.user.findMany({ where: receives(audience), select: { id: true, email: true, name: true, username: true }, orderBy: { id: 'asc' } });
  if (!users.length) return { success: false, error: 'Không có ai nhận email này.' };
  const { sent, failed } = await sendCampaign(admin.id, input, 'all' in audience, users);
  return { success: true, sent, failed };
}
