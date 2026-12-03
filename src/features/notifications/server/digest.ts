import 'server-only';

import { ArticleAudience, ArticleStatus } from '@prisma/client';
import { db } from '@/lib/db';
import { sendConsultationEmail } from '@/lib/email';
import { digestEmail } from '../lib/emails';

const DAY = 24 * 60 * 60_000;
const PERIOD = { DAILY: DAY, WEEKLY: 7 * DAY } as const;
const MAX_ARTICLES = 10;
/** Readers handled per run; the scheduler calls again for the rest. */
const BATCH = 200;

/**
 * Sends the digest to every reader who is due: follows at least one author, has the digest on (weekly by
 * default) and got the last one a full period ago. It covers articles published since then; a reader with
 * nothing new is moved on without an email. Safe to call often (e.g. hourly): nobody gets two in a period.
 */
export async function sendDueDigests(now = new Date()): Promise<{ checked: number; sent: number }> {
  const readers = await db.user.findMany({
    where: {
      status: 'ACTIVE',
      following: { some: {} },
      OR: [
        { notificationPrefs: null },
        { notificationPrefs: { digest: 'DAILY', OR: [{ lastDigestAt: null }, { lastDigestAt: { lte: new Date(now.getTime() - PERIOD.DAILY) } }] } },
        { notificationPrefs: { digest: 'WEEKLY', OR: [{ lastDigestAt: null }, { lastDigestAt: { lte: new Date(now.getTime() - PERIOD.WEEKLY) } }] } },
      ],
    },
    select: { id: true, email: true, notificationPrefs: { select: { digest: true, lastDigestAt: true } }, following: { select: { followingId: true } } },
    orderBy: { id: 'asc' },
    take: BATCH,
  });

  let sent = 0;
  for (const r of readers) {
    const frequency = r.notificationPrefs?.digest ?? 'WEEKLY';
    if (frequency === 'OFF') continue;
    const since = r.notificationPrefs?.lastDigestAt ?? new Date(now.getTime() - PERIOD[frequency]);
    const articles = await db.article.findMany({
      where: {
        authorId: { in: r.following.map(f => f.followingId) },
        status: ArticleStatus.PUBLISHED,
        audience: { not: ArticleAudience.PRIVATE },
        publishedAt: { gt: since, lte: now },
      },
      orderBy: { publishedAt: 'desc' },
      take: MAX_ARTICLES,
      select: { title: true, slug: true, readTime: true, summary: true, thumbnail: true, cover: true, author: { select: { name: true } } },
    });
    // Mark first, so a failure or a slow send never makes the next run send it again.
    await db.notificationPrefs.upsert({
      where: { userId: r.id },
      create: { userId: r.id, lastDigestAt: now },
      update: { lastDigestAt: now },
    });
    if (articles.length === 0 || !r.email) continue;
    await sendConsultationEmail(digestEmail({
      to: r.email, frequency,
      articles: articles.map(a => ({ title: a.title, slug: a.slug, readTime: a.readTime, summary: a.summary, image: a.thumbnail || a.cover, authorName: a.author.name })),
    }));
    sent++;
  }
  return { checked: readers.length, sent };
}
