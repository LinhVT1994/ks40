import 'server-only';
import { db } from '@/lib/db';
import { NotificationType } from '@prisma/client';
import { pushToUser } from '@/lib/sse';
import { sendConsultationEmail } from '@/lib/email';
import { notificationEmail, type EmailKind } from '@/features/notifications/lib/emails';

const PREF_FIELD = { likes: 'emailLikes', replies: 'emailReplies', reviews: 'emailReviews' } as const;
/** Same as the column defaults: replies and reviews on, likes off. */
const DEFAULT_ON: Record<EmailKind, boolean> = { likes: false, replies: true, reviews: true };

/** Emails a notification when the user has that kind switched on (or has never changed the default). */
async function emailNotification(userId: string, kind: EmailKind, title: string, options?: { message?: string; link?: string }) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { email: true, status: true, notificationPrefs: { select: { emailLikes: true, emailReplies: true, emailReviews: true } } },
  });
  if (!user?.email || user.status !== 'ACTIVE') return;
  const on = user.notificationPrefs ? user.notificationPrefs[PREF_FIELD[kind]] : DEFAULT_ON[kind];
  if (!on) return;
  await sendConsultationEmail(notificationEmail({ to: user.email, kind, title, message: options?.message, link: options?.link }));
}

// Dùng nội bộ — tạo notification cho user.
// Bọc try/catch vì hàm này thường được gọi fire-and-forget (`void createNotificationAction(...)`)
// → unhandled rejection sẽ làm crash Node process.
// `email`: also send it by email, if the user wants that kind (Settings → Thông báo).
export async function createNotificationAction(
  userId: string,
  type: NotificationType,
  title: string,
  options?: { message?: string; link?: string; email?: EmailKind },
) {
  try {
    const notif = await db.notification.create({
      data: {
        userId,
        type,
        title,
        message: options?.message,
        link:    options?.link,
      },
    });

    // Push real-time to connected SSE clients
    pushToUser(userId, 'notification', notif);
    if (options?.email) await emailNotification(userId, options.email, title, options);
  } catch (err) {
    console.error('[createNotificationAction] failed', { userId, type, title, err });
  }
}
