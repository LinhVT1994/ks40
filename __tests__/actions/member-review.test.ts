import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/auth', () => ({ auth: vi.fn() }));
vi.mock('@/lib/notifications', () => ({ createNotificationAction: vi.fn() }));
vi.mock('@/lib/db', () => ({ db: {
  user: { findUnique: vi.fn() },
  consultation: { findFirst: vi.fn(), findUnique: vi.fn() },
  orderItem: { findFirst: vi.fn() },
  memberReview: { count: vi.fn().mockResolvedValue(0), findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), upsert: vi.fn(), deleteMany: vi.fn(), groupBy: vi.fn(), findMany: vi.fn() },
} }));

import { auth } from '@/auth';
import { db } from '@/lib/db';
import { createNotificationAction } from '@/lib/notifications';
import { deleteMemberReviewAction, saveMemberReviewAction, saveSessionReviewAction } from '@/features/member/actions/review';
import { getMemberReviews, hasBoughtFrom } from '@/features/member/server/reviews';

type Fn = ReturnType<typeof vi.fn>;
const m = db as unknown as {
  user: { findUnique: Fn };
  consultation: { findFirst: Fn; findUnique: Fn };
  orderItem: { findFirst: Fn };
  memberReview: Record<'count' | 'findFirst' | 'findUnique' | 'create' | 'update' | 'upsert' | 'deleteMany' | 'groupBy' | 'findMany', Fn>;
};
const signIn = (id: string | null) => vi.mocked(auth).mockResolvedValue((id ? { user: { id, name: 'Người dùng' } } : null) as never);
const valid = { subjectId: 'seller', score: 5, comment: 'Sản phẩm rất hữu ích.' };
const past = new Date(Date.now() - 3_600_000);
const session = (over: object = {}) => ({
  id: 'c1', status: 'CONFIRMED', endAt: past, hostId: 'teacher', guestId: 'student',
  host: { id: 'teacher', username: 'teacher' }, guest: { id: 'student', username: 'student' }, ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  m.memberReview.count.mockResolvedValue(0);
  m.user.findUnique.mockResolvedValue({ id: 'seller', username: 'seller', status: 'ACTIVE' });
  m.consultation.findFirst.mockResolvedValue(null);
  m.orderItem.findFirst.mockResolvedValue(null);
  m.memberReview.findFirst.mockResolvedValue(null);
  m.memberReview.findUnique.mockResolvedValue(null);
});

describe('hasBoughtFrom', () => {
  it('needs a paid order with the seller, never yourself', async () => {
    expect(await hasBoughtFrom('buyer', 'seller')).toBe(false);
    expect(m.orderItem.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { sellerId: 'seller', order: { buyerId: 'buyer', status: 'PAID' } } }));
    m.orderItem.findFirst.mockResolvedValue({ id: 'item' });
    expect(await hasBoughtFrom('buyer', 'seller')).toBe(true);
    expect(await hasBoughtFrom('seller', 'seller')).toBe(false);
  });
});

describe('saveMemberReviewAction (buyer review)', () => {
  it('rejects signed-out users, bad input and self reviews', async () => {
    signIn(null);
    expect((await saveMemberReviewAction(valid)).success).toBe(false);
    signIn('buyer');
    expect((await saveMemberReviewAction({ ...valid, score: 6 })).success).toBe(false);
    expect((await saveMemberReviewAction({ ...valid, comment: '  ngắn  ' })).success).toBe(false);
    signIn('seller');
    expect((await saveMemberReviewAction(valid)).success).toBe(false);
    expect(m.memberReview.create).not.toHaveBeenCalled();
  });
  it('refuses people who never bought', async () => {
    signIn('buyer');
    expect(await saveMemberReviewAction(valid)).toEqual({ success: false, error: expect.stringContaining('đã mua') });
    expect(m.memberReview.create).not.toHaveBeenCalled();
  });
  it('creates a buyer review and notifies once; edits without notifying', async () => {
    signIn('buyer');
    m.orderItem.findFirst.mockResolvedValue({ id: 'item' });
    expect(await saveMemberReviewAction(valid)).toEqual({ success: true });
    expect(m.memberReview.create).toHaveBeenCalledWith({ data: { authorId: 'buyer', subjectId: 'seller', score: 5, comment: valid.comment } });
    expect(createNotificationAction).toHaveBeenCalledTimes(1);
    vi.clearAllMocks();
    m.user.findUnique.mockResolvedValue({ id: 'seller', username: 'seller', status: 'ACTIVE' });
    m.memberReview.findFirst.mockResolvedValue({ id: 'r1' });
    expect(await saveMemberReviewAction({ ...valid, score: 4 })).toEqual({ success: true });
    expect(m.memberReview.update).toHaveBeenCalledWith({ where: { id: 'r1' }, data: { score: 4, comment: valid.comment } });
    expect(m.orderItem.findFirst).not.toHaveBeenCalled();
    expect(createNotificationAction).not.toHaveBeenCalled();
  });
  it('deletes only the author’s own buyer review', async () => {
    signIn('buyer');
    m.memberReview.deleteMany.mockResolvedValue({ count: 1 });
    expect(await deleteMemberReviewAction('seller')).toEqual({ success: true });
    expect(m.memberReview.deleteMany).toHaveBeenCalledWith({ where: { authorId: 'buyer', subjectId: 'seller', consultationId: null } });
  });
});

describe('saveSessionReviewAction', () => {
  const input = { consultationId: 'c1', score: 5, comment: 'Buổi học rất bổ ích, cảm ơn!' };
  it('lets the student review the teacher after the session', async () => {
    signIn('student');
    m.consultation.findUnique.mockResolvedValue(session());
    expect(await saveSessionReviewAction(input)).toEqual({ success: true });
    expect(m.memberReview.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { authorId_consultationId: { authorId: 'student', consultationId: 'c1' } },
      create: { authorId: 'student', subjectId: 'teacher', consultationId: 'c1', score: 5, comment: input.comment },
    }));
    expect(createNotificationAction).toHaveBeenCalledWith('teacher', 'RATING', expect.any(String), expect.anything());
  });
  it('lets the teacher review the student back', async () => {
    signIn('teacher');
    m.consultation.findUnique.mockResolvedValue(session());
    expect(await saveSessionReviewAction(input)).toEqual({ success: true });
    expect(m.memberReview.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({ authorId: 'teacher', subjectId: 'student' }) }));
  });
  it('refuses outsiders, unfinished and unconfirmed sessions', async () => {
    signIn('outsider');
    m.consultation.findUnique.mockResolvedValue(session());
    expect((await saveSessionReviewAction(input)).success).toBe(false);
    signIn('student');
    m.consultation.findUnique.mockResolvedValue(session({ endAt: new Date(Date.now() + 3_600_000) }));
    expect((await saveSessionReviewAction(input)).success).toBe(false);
    m.consultation.findUnique.mockResolvedValue(session({ status: 'CANCELLED' }));
    expect((await saveSessionReviewAction(input)).success).toBe(false);
    expect(m.memberReview.upsert).not.toHaveBeenCalled();
  });
  it('does not notify again when editing', async () => {
    signIn('student');
    m.consultation.findUnique.mockResolvedValue(session());
    m.memberReview.findUnique.mockResolvedValue({ id: 'r1' });
    expect(await saveSessionReviewAction(input)).toEqual({ success: true });
    expect(createNotificationAction).not.toHaveBeenCalled();
  });
});

describe('getMemberReviews', () => {
  it('summarises scores, labels where each review came from and tells the viewer what they can do', async () => {
    m.memberReview.groupBy.mockResolvedValue([{ score: 5, _count: { _all: 3 } }, { score: 4, _count: { _all: 1 } }]);
    const now = new Date();
    m.memberReview.findMany.mockResolvedValue([
      { id: 'a', authorId: 'student', score: 5, comment: 'x'.repeat(10), createdAt: now, updatedAt: now, author: { name: 'S', username: null, image: null }, consultation: { hostId: 'seller', startAt: now, packageName: 'Mentoring' } },
      { id: 'b', authorId: 'buyer', score: 4, comment: 'y'.repeat(10), createdAt: now, updatedAt: now, author: { name: 'B', username: null, image: null }, consultation: null },
    ]);
    const anon = await getMemberReviews('seller');
    expect(anon).toMatchObject({ average: 4.8, count: 4, distribution: [0, 0, 0, 1, 3], access: 'signed_out' });
    expect(anon.reviews.map(r => r.context.kind)).toEqual(['student', 'buyer']);
    expect((await getMemberReviews('seller', 'seller')).access).toBe('self');
    expect((await getMemberReviews('seller', 'guest')).access).toBe('not_customer');
    m.memberReview.count.mockResolvedValue(1);
    expect((await getMemberReviews('seller', 'guest')).access).toBe('reviewed');
    m.consultation.findFirst.mockResolvedValue({ id: 'c1' });
    expect((await getMemberReviews('seller', 'guest')).access).toBe('session');
    m.orderItem.findFirst.mockResolvedValue({ id: 'item' });
    expect((await getMemberReviews('seller', 'guest')).access).toBe('ok');
  });
});
