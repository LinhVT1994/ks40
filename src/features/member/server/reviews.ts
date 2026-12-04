import 'server-only';

import { db } from '@/lib/db';

export const REVIEW_MIN = 10;
export const REVIEW_MAX = 1000;
const LIST_LIMIT = 30;

export type ReviewContext =
  | { kind: 'student'; date: string; packageName: string | null }  // a student about their teacher
  | { kind: 'teacher'; date: string; packageName: string | null }  // a teacher about their student
  | { kind: 'buyer' };

export type MemberReviewItem = {
  id: string;
  authorId: string;
  score: number;
  comment: string;
  createdAt: string;
  updatedAt: string;
  context: ReviewContext;
  author: { name: string; username: string | null; image: string | null };
};

export type MemberReviewSummary = {
  average: number;
  count: number;
  /** Counts for 1★ … 5★. */
  distribution: [number, number, number, number, number];
  reviews: MemberReviewItem[];
  /** The viewer's buyer review of this member (session reviews are written in the consultation list). */
  mine: { score: number; comment: string } | null;
  /**
   * ok: may write a buyer review here. session: has a finished session with this member to review
   * from the consultation list. reviewed: nothing left to write (already reviewed their sessions). Otherwise why not.
   */
  access: 'ok' | 'session' | 'reviewed' | 'signed_out' | 'self' | 'not_customer';
};

export const sessionFinished = (c: { status: string; endAt: Date }, now = new Date()) =>
  c.status === 'CONFIRMED' && c.endAt.getTime() <= now.getTime();

/** A paid order with one of the seller's products. */
export async function hasBoughtFrom(buyerId: string, sellerId: string): Promise<boolean> {
  if (buyerId === sellerId) return false;
  const item = await db.orderItem.findFirst({
    where: { sellerId, order: { buyerId, status: 'PAID' } },
    select: { id: true },
  });
  return !!item;
}

/** Whether the viewer has a finished session with the member that they have not reviewed yet. */
async function hasSessionToReview(viewerId: string, memberId: string): Promise<boolean> {
  const found = await db.consultation.findFirst({
    where: {
      status: 'CONFIRMED',
      endAt: { lte: new Date() },
      OR: [{ guestId: viewerId, hostId: memberId }, { hostId: viewerId, guestId: memberId }],
      reviews: { none: { authorId: viewerId } },
    },
    select: { id: true },
  });
  return !!found;
}

export async function getMemberReviews(subjectId: string, viewerId?: string): Promise<MemberReviewSummary> {
  const other = viewerId && viewerId !== subjectId;
  const [groups, rows, mine, bought, session, written] = await Promise.all([
    db.memberReview.groupBy({ by: ['score'], where: { subjectId }, _count: { _all: true } }),
    db.memberReview.findMany({
      where: { subjectId },
      orderBy: { createdAt: 'desc' },
      take: LIST_LIMIT,
      select: {
        id: true, authorId: true, score: true, comment: true, createdAt: true, updatedAt: true,
        author: { select: { name: true, username: true, image: true } },
        consultation: { select: { hostId: true, startAt: true, packageName: true } },
      },
    }),
    other ? db.memberReview.findFirst({ where: { authorId: viewerId, subjectId, consultationId: null }, select: { score: true, comment: true } }) : null,
    other ? hasBoughtFrom(viewerId, subjectId) : false,
    other ? hasSessionToReview(viewerId, subjectId) : false,
    other ? db.memberReview.count({ where: { authorId: viewerId, subjectId } }) : 0,
  ]);

  const distribution: MemberReviewSummary['distribution'] = [0, 0, 0, 0, 0];
  let sum = 0;
  for (const g of groups) { distribution[g.score - 1] = g._count._all; sum += g.score * g._count._all; }
  const count = distribution.reduce((a, b) => a + b, 0);

  return {
    average: count ? Math.round((sum / count) * 10) / 10 : 0,
    count,
    distribution,
    reviews: rows.map(({ consultation, ...r }) => ({
      ...r,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      context: !consultation ? { kind: 'buyer' as const }
        : { kind: consultation.hostId === subjectId ? 'student' as const : 'teacher' as const, date: consultation.startAt.toISOString(), packageName: consultation.packageName },
    })),
    mine,
    access: !viewerId ? 'signed_out' : viewerId === subjectId ? 'self' : bought || mine ? 'ok' : session ? 'session' : written > 0 ? 'reviewed' : 'not_customer',
  };
}

const EMPTY: MemberReviewSummary = { average: 0, count: 0, distribution: [0, 0, 0, 0, 0], reviews: [], mine: null, access: 'signed_out' };

/** Reviews are a side section: if loading them fails, the profile still renders without them. */
export async function getMemberReviewsSafe(subjectId: string, viewerId?: string): Promise<MemberReviewSummary> {
  try {
    return await getMemberReviews(subjectId, viewerId);
  } catch (err) {
    console.error('[getMemberReviews] failed', { subjectId, err });
    return EMPTY;
  }
}
