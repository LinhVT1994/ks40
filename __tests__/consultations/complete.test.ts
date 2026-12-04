import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('resend', () => ({ Resend: class { emails = { send: vi.fn() }; } }));

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/auth', () => ({ auth: vi.fn() }));
vi.mock('@/lib/notifications', () => ({ createNotificationAction: vi.fn() }));
vi.mock('@/lib/email', async () => ({ ...(await vi.importActual<object>('@/lib/email')), sendConsultationEmail: vi.fn() }));
vi.mock('@/lib/db', () => ({ db: { user: { findUnique: vi.fn() }, consultation: { findUnique: vi.fn(), updateMany: vi.fn() } } }));

import { auth } from '@/auth';
import { db } from '@/lib/db';
import { consultationEmailHtml, sendConsultationEmail } from '@/lib/email';
import { createNotificationAction } from '@/lib/notifications';
import { completeConsultationAction } from '@/features/consultations/actions/consultation';
import { completedEmail } from '@/features/consultations/lib/emails';

type Fn = ReturnType<typeof vi.fn>;
const m = db as unknown as { user: { findUnique: Fn }; consultation: { findUnique: Fn; updateMany: Fn } };
const hour = 3_600_000;
const booking = (over: object = {}) => ({
  id: 'c1', status: 'CONFIRMED', hostId: 'teacher', guestId: 'student', guestTimezone: 'Asia/Ho_Chi_Minh',
  startAt: new Date(Date.now() - hour / 4), endAt: new Date(Date.now() + hour / 4),
  host: { id: 'teacher', name: 'Thầy', email: 't@x', consultationSettings: { timezone: 'Asia/Ho_Chi_Minh', meetingUrl: null } },
  guest: { id: 'student', name: 'Trò', email: 's@x' }, ...over,
});
const as = (id: string) => {
  vi.mocked(auth).mockResolvedValue({ user: { id } } as never);
  m.user.findUnique.mockResolvedValue({ id, name: id === 'teacher' ? 'Thầy' : 'Trò', status: 'ACTIVE' });
};

beforeEach(() => { vi.clearAllMocks(); m.consultation.updateMany.mockResolvedValue({ count: 1 }); });

describe('completeConsultationAction', () => {
  it('lets the teacher end a session under way, then tells the student by notification and email', async () => {
    as('teacher');
    m.consultation.findUnique.mockResolvedValue(booking());
    expect(await completeConsultationAction('c1')).toEqual({ success: true });
    expect(m.consultation.updateMany).toHaveBeenCalledWith({ where: { id: 'c1', status: 'CONFIRMED', endAt: { gt: expect.any(Date) } }, data: { endAt: expect.any(Date) } });
    expect(createNotificationAction).toHaveBeenCalledWith('student', expect.anything(), expect.any(String), expect.anything());
    expect(sendConsultationEmail).toHaveBeenCalledWith(expect.objectContaining({ to: 's@x', ctaLabel: 'Đánh giá buổi học' }));
  });
  it('refuses the student, sessions not started yet and unconfirmed ones', async () => {
    as('student');
    m.consultation.findUnique.mockResolvedValue(booking());
    expect((await completeConsultationAction('c1')).success).toBe(false);
    as('teacher');
    m.consultation.findUnique.mockResolvedValue(booking({ startAt: new Date(Date.now() + hour), endAt: new Date(Date.now() + 2 * hour) }));
    expect((await completeConsultationAction('c1')).success).toBe(false);
    m.consultation.findUnique.mockResolvedValue(booking({ status: 'PENDING' }));
    expect((await completeConsultationAction('c1')).success).toBe(false);
    expect(m.consultation.updateMany).not.toHaveBeenCalled();
  });
  it('does nothing for a session that already ended', async () => {
    as('teacher');
    m.consultation.findUnique.mockResolvedValue(booking({ endAt: new Date(Date.now() - 1000) }));
    expect(await completeConsultationAction('c1')).toEqual({ success: true });
    expect(m.consultation.updateMany).not.toHaveBeenCalled();
    expect(sendConsultationEmail).not.toHaveBeenCalled();
  });
});

describe('consultation email', () => {
  it('escapes names and links to reviews', () => {
    const html = consultationEmailHtml(completedEmail({ to: 'x', hostName: '<b>Thầy</b>', when: '20:00' }));
    expect(html).toContain('&lt;b&gt;Thầy&lt;/b&gt;');
    expect(html).not.toContain('<b>Thầy</b>');
    expect(html).toContain('/consultations');
  });
});
