'use server';

import { revalidatePath } from 'next/cache';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { createNotificationAction } from '@/lib/notifications';
import { REVIEW_MAX, REVIEW_MIN, hasBoughtFrom, sessionFinished } from '../server/reviews';

type Result = { success: true } | { success: false; error: string };

const profilePath = (u: { id: string; username: string | null }) => `/@${u.username ?? u.id}`;

function validate(score: unknown, comment: unknown): { score: number; comment: string } | string {
  const s = Number(score);
  if (!Number.isInteger(s) || s < 1 || s > 5) return 'Hãy chọn từ 1 đến 5 sao.';
  const c = String(comment ?? '').trim();
  if (c.length < REVIEW_MIN) return `Nhận xét cần ít nhất ${REVIEW_MIN} ký tự.`;
  if (c.length > REVIEW_MAX) return `Nhận xét tối đa ${REVIEW_MAX} ký tự.`;
  return { score: s, comment: c };
}

/** A buyer's review of a seller, written on the seller's profile. */
export async function saveMemberReviewAction(input: { subjectId: string; score: number; comment: string }): Promise<Result> {
  const session = await auth();
  const authorId = session?.user?.id;
  if (!authorId) return { success: false, error: 'Bạn cần đăng nhập để đánh giá.' };
  const v = validate(input.score, input.comment);
  if (typeof v === 'string') return { success: false, error: v };

  const subject = await db.user.findUnique({ where: { id: String(input.subjectId) }, select: { id: true, username: true, status: true } });
  if (!subject || subject.status !== 'ACTIVE') return { success: false, error: 'Không tìm thấy thành viên này.' };
  if (subject.id === authorId) return { success: false, error: 'Bạn không thể tự đánh giá mình.' };

  const existing = await db.memberReview.findFirst({ where: { authorId, subjectId: subject.id, consultationId: null }, select: { id: true } });
  // A review stays editable once written, even if the order is later refunded.
  if (!existing && !(await hasBoughtFrom(authorId, subject.id))) {
    return { success: false, error: 'Chỉ người đã mua sản phẩm của thành viên này mới đánh giá ở đây được.' };
  }
  if (existing) await db.memberReview.update({ where: { id: existing.id }, data: v });
  else await db.memberReview.create({ data: { authorId, subjectId: subject.id, ...v } });

  if (!existing) {
    void createNotificationAction(subject.id, 'RATING', `${session.user?.name ?? 'Một thành viên'} đã đánh giá bạn ${v.score}★`, {
      message: v.comment.slice(0, 140), link: '/me?tab=reviews', email: 'reviews',
    });
  }
  revalidatePath(profilePath(subject));
  return { success: true };
}

export async function deleteMemberReviewAction(subjectId: string): Promise<Result> {
  const session = await auth();
  const authorId = session?.user?.id;
  if (!authorId) return { success: false, error: 'Bạn cần đăng nhập.' };
  const { count } = await db.memberReview.deleteMany({ where: { authorId, subjectId: String(subjectId), consultationId: null } });
  if (!count) return { success: false, error: 'Không tìm thấy đánh giá của bạn.' };
  const subject = await db.user.findUnique({ where: { id: String(subjectId) }, select: { id: true, username: true } });
  if (subject) revalidatePath(profilePath(subject));
  return { success: true };
}

/**
 * Review one finished session. The student reviews the teacher and the teacher reviews the student;
 * it shows on the other person's profile. Editable afterwards.
 */
export async function saveSessionReviewAction(input: { consultationId: string; score: number; comment: string }): Promise<Result> {
  const session = await auth();
  const authorId = session?.user?.id;
  if (!authorId) return { success: false, error: 'Bạn cần đăng nhập.' };
  const v = validate(input.score, input.comment);
  if (typeof v === 'string') return { success: false, error: v };

  const c = await db.consultation.findUnique({
    where: { id: String(input.consultationId) },
    select: {
      id: true, status: true, endAt: true, hostId: true, guestId: true,
      host: { select: { id: true, username: true } }, guest: { select: { id: true, username: true } },
    },
  });
  if (!c || (c.hostId !== authorId && c.guestId !== authorId)) return { success: false, error: 'Không tìm thấy buổi tư vấn.' };
  if (!sessionFinished(c)) return { success: false, error: 'Bạn có thể đánh giá sau khi buổi tư vấn kết thúc.' };
  const asTeacher = c.hostId === authorId;
  const subject = asTeacher ? c.guest : c.host;

  const key = { authorId_consultationId: { authorId, consultationId: c.id } };
  const existing = await db.memberReview.findUnique({ where: key, select: { id: true } });
  await db.memberReview.upsert({
    where: key,
    create: { authorId, subjectId: subject.id, consultationId: c.id, ...v },
    update: v,
  });

  if (!existing) {
    const who = session.user?.name ?? (asTeacher ? 'Người tư vấn' : 'Học viên');
    void createNotificationAction(subject.id, 'RATING', `${who} đã đánh giá buổi tư vấn ${v.score}★`, {
      message: v.comment.slice(0, 140), link: '/consultations', email: 'reviews',
    });
  }
  revalidatePath('/consultations');
  revalidatePath(profilePath(subject));
  return { success: true };
}
