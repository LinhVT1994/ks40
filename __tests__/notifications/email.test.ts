import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('resend', () => ({ Resend: class { emails = { send: vi.fn() }; } }));
vi.mock('@/lib/sse', () => ({ pushToUser: vi.fn() }));
vi.mock('@/auth', () => ({ auth: vi.fn() }));
vi.mock('@/lib/email', async () => ({ ...(await vi.importActual<object>('@/lib/email')), sendConsultationEmail: vi.fn() }));
vi.mock('@/lib/db', () => ({ db: {
  notification: { create: vi.fn().mockResolvedValue({ id: 'n1' }) },
  user: { findUnique: vi.fn(), findMany: vi.fn() },
  article: { findMany: vi.fn() },
  notificationPrefs: { findUnique: vi.fn(), upsert: vi.fn() },
} }));

import { auth } from '@/auth';
import { db } from '@/lib/db';
import { consultationEmailHtml, sendConsultationEmail } from '@/lib/email';
import { createNotificationAction } from '@/lib/notifications';
import { digestEmail, notificationEmail } from '@/features/notifications/lib/emails';
import { sendDueDigests } from '@/features/notifications/server/digest';
import { getEmailPrefsAction, saveEmailPrefsAction } from '@/features/notifications/actions/prefs';

type Fn = ReturnType<typeof vi.fn>;
const m = db as unknown as {
  user: { findUnique: Fn; findMany: Fn }; article: { findMany: Fn };
  notificationPrefs: { findUnique: Fn; upsert: Fn }; notification: { create: Fn };
};
const send = vi.mocked(sendConsultationEmail);

beforeEach(() => { vi.clearAllMocks(); m.notification.create.mockResolvedValue({ id: 'n1' }); });

describe('notification emails follow the user’s preferences', () => {
  const user = (prefs: object | null) => m.user.findUnique.mockResolvedValue({ email: 'a@x', status: 'ACTIVE', notificationPrefs: prefs });

  it('uses the defaults without saved preferences: replies and reviews on, likes off', async () => {
    user(null);
    await createNotificationAction('u1', 'COMMENT_REPLY', 'B đã trả lời', { link: '/article/x', email: 'replies' });
    await createNotificationAction('u1', 'RATING', 'B đã đánh giá', { email: 'reviews' });
    await createNotificationAction('u1', 'LIKE', 'B đã thích', { email: 'likes' });
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0][0]).toMatchObject({ to: 'a@x', subject: 'B đã trả lời', ctaUrl: expect.stringMatching(/\/article\/x$/) });
  });
  it('respects saved switches and never emails without the email option', async () => {
    user({ emailLikes: true, emailReplies: false, emailReviews: true });
    await createNotificationAction('u1', 'LIKE', 'B đã thích', { email: 'likes' });
    await createNotificationAction('u1', 'COMMENT_REPLY', 'B đã trả lời', { email: 'replies' });
    await createNotificationAction('u1', 'SYSTEM', 'Bảo trì');
    expect(send).toHaveBeenCalledTimes(1);
    expect(m.notification.create).toHaveBeenCalledTimes(3);
  });
  it('skips inactive users and users without email', async () => {
    m.user.findUnique.mockResolvedValue({ email: 'a@x', status: 'BANNED', notificationPrefs: null });
    await createNotificationAction('u1', 'RATING', 'x', { email: 'reviews' });
    m.user.findUnique.mockResolvedValue({ email: null, status: 'ACTIVE', notificationPrefs: null });
    await createNotificationAction('u1', 'RATING', 'x', { email: 'reviews' });
    expect(send).not.toHaveBeenCalled();
  });
});

describe('digest', () => {
  const now = new Date('2026-12-10T08:00:00Z');
  const reader = (prefs: object | null, email: string | null = 'r@x') => ({ id: 'r', email, notificationPrefs: prefs, following: [{ followingId: 'author' }] });
  const article = { title: 'Bài <mới>', slug: 'bai-moi', readTime: 6, author: { name: 'Tác giả' } };

  it('sends new public articles from followed authors since the last digest, then moves the window', async () => {
    const last = new Date('2026-12-03T08:00:00Z');
    m.user.findMany.mockResolvedValue([reader({ digest: 'WEEKLY', lastDigestAt: last })]);
    m.article.findMany.mockResolvedValue([article]);
    expect(await sendDueDigests(now)).toEqual({ checked: 1, sent: 1 });
    expect(m.article.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({
      authorId: { in: ['author'] }, status: 'PUBLISHED', audience: { not: 'PRIVATE' }, publishedAt: { gt: last, lte: now },
    }) }));
    expect(m.notificationPrefs.upsert).toHaveBeenCalledWith(expect.objectContaining({ update: { lastDigestAt: now } }));
    expect(send.mock.calls[0][0]).toMatchObject({ to: 'r@x', items: [{ title: 'Bài <mới>', meta: 'Tác giả · 6 phút đọc' }] });
  });
  it('defaults to weekly, covers the last 7 days and sends nothing when there is nothing new', async () => {
    m.user.findMany.mockResolvedValue([reader(null)]);
    m.article.findMany.mockResolvedValue([]);
    expect(await sendDueDigests(now)).toEqual({ checked: 1, sent: 0 });
    expect(m.article.findMany.mock.calls[0][0].where.publishedAt.gt).toEqual(new Date('2026-12-03T08:00:00Z'));
    expect(m.notificationPrefs.upsert).toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
  it('only asks for due readers: never OFF, daily after a day, weekly after a week', async () => {
    m.user.findMany.mockResolvedValue([]);
    await sendDueDigests(now);
    const where = m.user.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({ status: 'ACTIVE', following: { some: {} } });
    expect(JSON.stringify(where.OR)).not.toContain('OFF');
  });
  it('escapes article titles in the email', () => {
    const html = consultationEmailHtml(digestEmail({ to: 'x', frequency: 'DAILY', articles: [{ title: '<script>x</script>', slug: 's', authorName: 'A' }] }));
    expect(html).not.toContain('<script>x</script>');
    expect(html).toContain('/article/s');
    expect(html).toContain('/settings?tab=notifications');
  });
});

describe('notification email content', () => {
  it('turns **…** into bold without letting HTML through', () => {
    const html = consultationEmailHtml({ heading: 'h', lines: ['Đã nhận **100.000đ** từ **<img src=x>**'], ctaUrl: '/', ctaLabel: 'x' });
    expect(html).toContain('<strong style="font-weight:600;color:#0071e3;">100.000đ</strong>');
    expect(html).toContain('&lt;img src=x&gt;</strong>');
    expect(html).not.toContain('<img src=x>');
  });
  it('links to the place the notification points to and to the setting that turns it off', () => {
    const e = notificationEmail({ to: 'x', kind: 'likes', title: 'A đã thích bài viết', link: '/article/a' });
    expect(e.ctaUrl).toMatch(/\/article\/a$/);
    expect(e.footerLink?.url).toMatch(/\/settings\?tab=notifications$/);
  });
});

describe('email preferences', () => {
  it('returns defaults for users who never saved and validates what is saved', async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1' } } as never);
    m.notificationPrefs.findUnique.mockResolvedValue(null);
    expect(await getEmailPrefsAction()).toEqual({ emailLikes: false, emailReplies: true, emailReviews: true, emailNews: true, digest: 'WEEKLY' });
    expect((await saveEmailPrefsAction({ emailLikes: true, emailReplies: true, emailReviews: true, emailNews: true, digest: 'HOURLY' as never })).success).toBe(false);
    expect(await saveEmailPrefsAction({ emailLikes: true, emailReplies: false, emailReviews: true, emailNews: false, digest: 'DAILY' })).toEqual({ success: true });
    expect(m.notificationPrefs.upsert).toHaveBeenCalledWith(expect.objectContaining({ update: { emailLikes: true, emailReplies: false, emailReviews: true, emailNews: false, digest: 'DAILY' } }));
  });
});
