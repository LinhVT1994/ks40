import 'server-only';

import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { searchTerms, toTsQuery } from '../lib/search-terms';
import { readableSpaces } from './community';

/*
 * The community's knowledge, for its members' AI (MCP search_feed_answers, list_faq_candidates): the questions asked
 * on the feed with the answer their asker chose, or the first replies while none is chosen, and the groups' notes
 * (Ghi chú). Searched with Postgres full-text search over the words without accents (unaccent, 'simple' config), so
 * "phien ban revit" finds "phiên bản Revit"; a question counts once its asker chose an answer or someone replied.
 * Only what the member may read: channels, and the groups they're in.
 *
 * Ranking: how well the words match (the question weighs most, then its answer, then the replies, ts_rank_cd), twice
 * for a solved question, a little more for every heart.
 */

type Reader = { id: string; role?: string | null } | null;

export type KnowledgeHit =
  | {
    kind: 'question'; id: string; space: { slug: string; name: string }; createdAt: Date; likes: number;
    question: string; asker: string | null;
    answer: { id: string; content: string; author: string | null } | null;
    /** While no answer is chosen: the first replies, oldest first. */
    replies: { id: string; content: string; author: string | null }[];
  }
  | { kind: 'note'; id: string; space: { slug: string; name: string }; updatedAt: Date; title: string; content: string; pinned: boolean };

const MAX_LIMIT = 20;
/** Replies read into a question's text, and shown when it has no answer. */
const REPLIES_INDEXED = 20;
const REPLIES_SHOWN = 3;

async function readableSpaceIds(user: Reader, spaceId?: string): Promise<string[]> {
  const rows = await db.feedSpace.findMany({ where: { ...readableSpaces(user), ...(spaceId && { id: spaceId }) }, select: { id: true } });
  return rows.map(r => r.id);
}

type QuestionRow = {
  id: string; spaceId: string; content: string; createdAt: Date; asker: string | null; likes: number;
  answerId: string | null; answer: string | null; answerer: string | null; rank: number;
};

/** What the community already knows about `query`, best first. `spaceId` keeps it to one channel or group. */
export async function searchKnowledge(user: Reader, query: string, opts: { spaceId?: string; limit?: number; solvedOnly?: boolean; notes?: boolean } = {}) {
  const terms = searchTerms(query);
  if (!terms.length) return { terms, hits: [] as KnowledgeHit[] };
  const limit = Math.min(Math.max(opts.limit ?? 8, 1), MAX_LIMIT);
  const spaceIds = await readableSpaceIds(user, opts.spaceId);
  if (!spaceIds.length) return { terms, hits: [] };
  const tsq = toTsQuery(terms);

  const questions = await db.$queryRaw<QuestionRow[]>`
    WITH q AS (SELECT to_tsquery('simple', ${tsq}) AS query),
    docs AS (
      SELECT p.id, p."spaceId", p.content, p."createdAt", u.name AS asker, p."answerId",
        a.content AS answer, au.name AS answerer,
        (SELECT count(*)::int FROM "FeedPostLike" l WHERE l."postId" = p.id) AS likes,
        (SELECT string_agg(c.content, ' ') FROM (
          SELECT c.content FROM "FeedComment" c WHERE c."postId" = p.id AND c.status = 'VISIBLE' ORDER BY c."createdAt" LIMIT ${REPLIES_INDEXED}
        ) c) AS replies
      FROM "FeedPost" p
      JOIN "User" u ON u.id = p."authorId"
      LEFT JOIN "FeedComment" a ON a.id = p."answerId" AND a.status = 'VISIBLE'
      LEFT JOIN "User" au ON au.id = a."authorId"
      WHERE p.question AND p.status = 'VISIBLE' AND p.event IS NULL AND p."spaceId" = ANY(${spaceIds})
        ${opts.solvedOnly ? Prisma.sql`AND a.id IS NOT NULL` : Prisma.empty}
    ),
    scored AS (
      SELECT d.*, ts_rank_cd(
        setweight(to_tsvector('simple', unaccent(d.content)), 'A')
        || setweight(to_tsvector('simple', unaccent(coalesce(d.answer, ''))), 'B')
        || setweight(to_tsvector('simple', unaccent(coalesce(d.replies, ''))), 'C'),
        q.query) AS match
      FROM docs d, q
      WHERE (d.answer IS NOT NULL OR d.replies IS NOT NULL)
        AND (to_tsvector('simple', unaccent(d.content || ' ' || coalesce(d.answer, '') || ' ' || coalesce(d.replies, ''))) @@ q.query)
    )
    SELECT id, "spaceId", content, "createdAt", asker, likes, "answerId", answer, answerer,
      (match * CASE WHEN answer IS NOT NULL THEN 2 ELSE 1 END * (1 + ln(1 + likes) / 4))::float8 AS rank
    FROM scored ORDER BY rank DESC, "createdAt" DESC LIMIT ${limit}`;

  const notes = opts.notes === false ? [] : await db.$queryRaw<{ id: string; spaceId: string; title: string; content: string; pinned: boolean; updatedAt: Date; rank: number }[]>`
    WITH q AS (SELECT to_tsquery('simple', ${tsq}) AS query)
    SELECT d.id, d."spaceId", d.title, d.content, d.pinned, d."updatedAt",
      (ts_rank_cd(setweight(to_tsvector('simple', unaccent(d.title)), 'A') || setweight(to_tsvector('simple', unaccent(d.content)), 'B'), q.query)
        * CASE WHEN d.pinned THEN 1.5 ELSE 1 END)::float8 AS rank
    FROM "FeedDoc" d, q
    WHERE d."spaceId" = ANY(${spaceIds}) AND to_tsvector('simple', unaccent(d.title || ' ' || d.content)) @@ q.query
    ORDER BY rank DESC LIMIT ${limit}`;

  const spaces = new Map((await db.feedSpace.findMany({
    where: { id: { in: [...new Set([...questions, ...notes].map(r => r.spaceId))] } }, select: { id: true, slug: true, name: true },
  })).map(s => [s.id, { slug: s.slug, name: s.name }]));
  const open = questions.filter(q => !q.answer).map(q => q.id);
  const replies = open.length ? await db.feedComment.findMany({
    where: { postId: { in: open }, status: 'VISIBLE' }, orderBy: { createdAt: 'asc' },
    select: { id: true, postId: true, content: true, author: { select: { name: true } } },
  }) : [];

  const scored: { rank: number; hit: KnowledgeHit }[] = [
    ...questions.map(q => ({
      rank: q.rank,
      hit: {
        kind: 'question' as const, id: q.id, space: spaces.get(q.spaceId)!, createdAt: q.createdAt, likes: q.likes, question: q.content, asker: q.asker,
        answer: q.answer && q.answerId ? { id: q.answerId, content: q.answer, author: q.answerer } : null,
        replies: replies.filter(r => r.postId === q.id).slice(0, REPLIES_SHOWN).map(r => ({ id: r.id, content: r.content, author: r.author.name })),
      },
    })),
    ...notes.map(n => ({
      rank: n.rank,
      hit: { kind: 'note' as const, id: n.id, space: spaces.get(n.spaceId)!, updatedAt: n.updatedAt, title: n.title, content: n.content, pinned: n.pinned },
    })),
  ];
  scored.sort((a, b) => b.rank - a.rank);
  return { terms, hits: scored.slice(0, limit).map(s => s.hit) };
}

/**
 * Solved questions in a channel or group that no note of it links to yet, most hearted first: what is worth writing
 * into the space's FAQ (Ghi chú). A note "covers" a question when it links to it (/community/post/<id>).
 */
export async function faqCandidates(spaceId: string, limit = 10) {
  const notes = await db.feedDoc.findMany({ where: { spaceId }, select: { content: true } });
  const linked = new Set(notes.flatMap(n => [...n.content.matchAll(/\/post\/([a-z0-9]+)/gi)].map(m => m[1])));
  const rows = await db.feedPost.findMany({
    where: { spaceId, question: true, status: 'VISIBLE', event: null, answerId: { not: null }, answer: { status: 'VISIBLE' } },
    orderBy: { createdAt: 'desc' }, take: 200,
    select: {
      id: true, content: true, createdAt: true, author: { select: { name: true } },
      answer: { select: { id: true, content: true, author: { select: { name: true } } } },
      _count: { select: { likes: true, comments: { where: { status: 'VISIBLE' } } } },
    },
  });
  return rows
    .filter(r => !linked.has(r.id))
    .sort((a, b) => (b._count.likes * 2 + b._count.comments) - (a._count.likes * 2 + a._count.comments) || b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, Math.min(Math.max(limit, 1), 30));
}
