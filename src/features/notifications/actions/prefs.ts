'use server';

import { auth } from '@/auth';
import { db } from '@/lib/db';

export type EmailPrefs = { emailLikes: boolean; emailReplies: boolean; emailReviews: boolean; emailNews: boolean; digest: 'OFF' | 'DAILY' | 'WEEKLY' };

/** Same as the column defaults, for users who never saved preferences. */
const DEFAULTS: EmailPrefs = { emailLikes: false, emailReplies: true, emailReviews: true, emailNews: true, digest: 'WEEKLY' };

export async function getEmailPrefsAction(): Promise<EmailPrefs | null> {
  const userId = (await auth())?.user?.id;
  if (!userId) return null;
  const row = await db.notificationPrefs.findUnique({
    where: { userId },
    select: { emailLikes: true, emailReplies: true, emailReviews: true, emailNews: true, digest: true },
  });
  return row ?? DEFAULTS;
}

export async function saveEmailPrefsAction(input: EmailPrefs): Promise<{ success: true } | { success: false; error: string }> {
  const userId = (await auth())?.user?.id;
  if (!userId) return { success: false, error: 'Bạn cần đăng nhập' };
  if (!['OFF', 'DAILY', 'WEEKLY'].includes(input?.digest)) return { success: false, error: 'Tần suất không hợp lệ' };
  const data = {
    emailLikes: input.emailLikes === true,
    emailReplies: input.emailReplies === true,
    emailReviews: input.emailReviews === true,
    emailNews: input.emailNews === true,
    digest: input.digest,
  };
  await db.notificationPrefs.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  return { success: true };
}
