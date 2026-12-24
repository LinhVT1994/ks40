'use server';

import { auth } from '@/auth';
import { db } from '@/lib/db';
import { SITE_URL } from '@/lib/seo';
import { consultationEmailHtml, sendBroadcast } from '@/lib/email';
import { broadcastEmail, type Broadcast } from '@/features/notifications/lib/emails';
import { emailCards } from '@/features/notifications/server/link-cards';
import { unsubscribeUrls } from '@/features/notifications/server/unsubscribe';

/** Everyone, or the people chosen. */
export type BroadcastAudience = { all: true } | { userIds: string[] };
type Result<T> = ({ success: true } & T) | { success: false; error: string };

async function requireAdmin() {
  const user = (await auth())?.user as { id?: string; role?: string; email?: string | null } | undefined;
  if (!user?.id || user.role !== 'ADMIN') throw new Error('Unauthorized');
  return { id: user.id, email: user.email };
}

/** The email with its link cards, ready to show or send. */
const compose = async (input: Broadcast) => broadcastEmail({ ...input, subject: input.subject.trim() }, await emailCards(input.content));

/** Active accounts that have not turned these emails off. */
const receives = (audience: BroadcastAudience) => ({
  status: 'ACTIVE' as const,
  OR: [{ notificationPrefs: null }, { notificationPrefs: { emailNews: true } }],
  ...('userIds' in audience ? { id: { in: audience.userIds } } : {}),
});

function problem({ subject, content }: Broadcast): string | null {
  if (!subject?.trim()) return 'Cần có tiêu đề.';
  if (!content?.trim()) return 'Cần có nội dung.';
  return null;
}

/** The email as it will arrive, with the site's pictures taken from the server it is previewed on. */
export async function previewBroadcastAction(input: Broadcast): Promise<string> {
  await requireAdmin();
  return consultationEmailHtml({
    ...await compose({ ...input, subject: input.subject.trim() || 'Tiêu đề email', content: input.content.trim() || 'Nội dung sẽ hiện ở đây.' }),
    footerLink: { label: 'Hủy nhận email này', url: '#' },
  }).replaceAll(`src="${SITE_URL}/`, 'src="/');
}

export async function countBroadcastAction(audience: BroadcastAudience): Promise<number> {
  await requireAdmin();
  return db.user.count({ where: receives(audience) });
}

/** To the admin alone, to see it in a real inbox first. */
export async function testBroadcastAction(input: Broadcast): Promise<Result<{ to: string }>> {
  const admin = await requireAdmin();
  const error = problem(input);
  if (error) return { success: false, error };
  if (!admin.email) return { success: false, error: 'Tài khoản của bạn chưa có email.' };
  const { sent } = await sendBroadcast([{ address: admin.email, ...unsubscribeUrls(admin.id) }], await compose(input));
  return sent ? { success: true, to: admin.email } : { success: false, error: 'Không gửi được email thử.' };
}

export async function sendBroadcastAction(input: Broadcast, audience: BroadcastAudience): Promise<Result<{ sent: number; failed: number }>> {
  await requireAdmin();
  const error = problem(input);
  if (error) return { success: false, error };
  const users = await db.user.findMany({ where: receives(audience), select: { id: true, email: true }, orderBy: { id: 'asc' } });
  if (!users.length) return { success: false, error: 'Không có ai nhận email này.' };
  const result = await sendBroadcast(users.map(u => ({ address: u.email, ...unsubscribeUrls(u.id) })), await compose(input));
  return { success: true, ...result };
}
