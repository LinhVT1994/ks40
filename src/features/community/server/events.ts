import 'server-only';

import { db } from '@/lib/db';
import { extractMentions } from '../lib/mentions';
import { readableSpaces } from './community';

/*
 * What happened on the feed that is the member's to act on, for their AI (MCP get_feed_events): someone joined one of
 * their groups, a question waits for an answer in a space they're in, someone commented on their post or answered
 * their comment, mentioned them, chose their answer, or gave them a task. Read from the feed's own rows, no table of
 * its own: the cursor is a time (`since`) the caller keeps, and what the member already did (greeted the newcomer,
 * answered the question, replied to the comment) drops out by itself, so a second look shows only what's left.
 */

export type FeedEventKind = 'member_joined' | 'question_open' | 'comment_on_my_post' | 'reply_to_me' | 'mention' | 'answer_accepted' | 'task_assigned';

export type FeedEvent = {
  kind: FeedEventKind;
  at: Date;
  space: { slug: string; name: string };
  /** Who did it. */
  actor: { name: string | null; viaAi: boolean } | null;
  postId: string | null;
  commentId: string | null;
  taskId: string | null;
  /** The words of the post, comment or task, clipped. */
  excerpt: string;
};

type Me = { id: string; role?: string | null; username?: string | null };

const MAX_EVENTS = 50;
const clip = (s: string, n = 280) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const spaceSel = { select: { slug: true, name: true } } as const;
const authorSel = { select: { name: true } } as const;

/**
 * The member's events after `since`, oldest first, at most `limit` (≤ 50), and the time to pass as `since` next: now
 * when all were shown, else the last one shown, so the next look carries on where this one stopped.
 */
export async function feedEvents(me: Me, opts: { since: Date; limit?: number; kinds?: FeedEventKind[] }) {
  const limit = Math.min(Math.max(opts.limit ?? 30, 1), MAX_EVENTS);
  const want = (k: FeedEventKind) => !opts.kinds?.length || opts.kinds.includes(k);
  const since = opts.since;
  const now = new Date();
  // Where they are: their groups and the channels they follow, and only while they can still read them.
  const mySpaces = { ...readableSpaces(me), members: { some: { userId: me.id } } };
  const visible = { status: 'VISIBLE' as const };
  const notMine = { authorId: { not: me.id } };

  const [joins, questions, onMyPosts, replies, mentionPosts, mentionComments, answered, tasks] = await Promise.all([
    want('member_joined') ? db.feedPost.findMany({
      where: { event: 'JOINED', ...notMine, createdAt: { gt: since }, space: { ...mySpaces, kind: 'GROUP' }, likes: { none: { userId: me.id } } },
      orderBy: { createdAt: 'asc' }, take: limit,
      select: { id: true, createdAt: true, author: authorSel, space: spaceSel },
    }) : [],
    want('question_open') ? db.feedPost.findMany({
      where: {
        question: true, answerId: null, event: null, ...visible, ...notMine, createdAt: { gt: since }, space: mySpaces,
        comments: { none: { authorId: me.id } },
      },
      orderBy: { createdAt: 'asc' }, take: limit,
      select: { id: true, createdAt: true, content: true, viaAi: true, author: authorSel, space: spaceSel },
    }) : [],
    want('comment_on_my_post') ? db.feedComment.findMany({
      where: {
        ...visible, ...notMine, parentId: null, createdAt: { gt: since },
        post: { authorId: me.id, ...visible, space: readableSpaces(me) },
        replies: { none: { authorId: me.id } },
      },
      orderBy: { createdAt: 'asc' }, take: limit,
      select: { id: true, createdAt: true, content: true, viaAi: true, postId: true, author: authorSel, post: { select: { space: spaceSel } } },
    }) : [],
    // A reply under a thread the member wrote in. Replies hang off the top comment, so "to me" is a thread I started
    // or a reply that names me; a thread on my own post is already counted above.
    want('reply_to_me') ? db.feedComment.findMany({
      where: {
        ...visible, ...notMine, createdAt: { gt: since }, parent: { authorId: me.id },
        post: { ...visible, space: readableSpaces(me) },
      },
      orderBy: { createdAt: 'asc' }, take: limit,
      select: { id: true, createdAt: true, content: true, viaAi: true, postId: true, parentId: true, author: authorSel, post: { select: { space: spaceSel } } },
    }) : [],
    want('mention') && me.username ? db.feedPost.findMany({
      where: { ...visible, ...notMine, event: null, createdAt: { gt: since }, content: { contains: `@${me.username}`, mode: 'insensitive' }, space: readableSpaces(me) },
      orderBy: { createdAt: 'asc' }, take: limit,
      select: { id: true, createdAt: true, content: true, viaAi: true, author: authorSel, space: spaceSel },
    }) : [],
    want('mention') && me.username ? db.feedComment.findMany({
      where: { ...visible, ...notMine, createdAt: { gt: since }, content: { contains: `@${me.username}`, mode: 'insensitive' }, post: { ...visible, space: readableSpaces(me) } },
      orderBy: { createdAt: 'asc' }, take: limit,
      select: { id: true, createdAt: true, content: true, viaAi: true, postId: true, author: authorSel, post: { select: { space: spaceSel } } },
    }) : [],
    want('answer_accepted') ? db.feedPost.findMany({
      where: { ...visible, ...notMine, answeredAt: { gt: since }, answer: { authorId: me.id }, space: readableSpaces(me) },
      orderBy: { answeredAt: 'asc' }, take: limit,
      select: { id: true, answeredAt: true, content: true, answerId: true, author: authorSel, space: spaceSel },
    }) : [],
    want('task_assigned') ? db.feedTask.findMany({
      where: {
        assigneeId: me.id, status: { not: 'DONE' }, updatedAt: { gt: since }, space: readableSpaces(me),
        OR: [{ createdById: null }, { createdById: { not: me.id } }],
      },
      orderBy: { updatedAt: 'asc' }, take: limit,
      select: { id: true, updatedAt: true, title: true, dueAt: true, viaAi: true, createdBy: authorSel, space: spaceSel },
    }) : [],
  ]);

  const events: FeedEvent[] = [];
  const base = { postId: null, commentId: null, taskId: null };
  for (const p of joins) events.push({ ...base, kind: 'member_joined', at: p.createdAt, space: p.space, actor: { name: p.author.name, viaAi: false }, postId: p.id, excerpt: '' });
  for (const p of questions) events.push({ ...base, kind: 'question_open', at: p.createdAt, space: p.space, actor: { name: p.author.name, viaAi: p.viaAi }, postId: p.id, excerpt: clip(p.content) });
  const seenComments = new Set<string>();
  for (const c of onMyPosts) {
    seenComments.add(c.id);
    events.push({ ...base, kind: 'comment_on_my_post', at: c.createdAt, space: c.post.space, actor: { name: c.author.name, viaAi: c.viaAi }, postId: c.postId, commentId: c.id, excerpt: clip(c.content) });
  }
  for (const c of replies) {
    if (seenComments.has(c.id)) continue;
    seenComments.add(c.id);
    events.push({ ...base, kind: 'reply_to_me', at: c.createdAt, space: c.post.space, actor: { name: c.author.name, viaAi: c.viaAi }, postId: c.postId, commentId: c.id, excerpt: clip(c.content) });
  }
  // "contains" is a first sieve; the mention rule (not inside an email, not in code) decides.
  const names = (s: string) => extractMentions(s).includes(me.username!.toLowerCase());
  const seenPosts = new Set(questions.map(q => q.id));
  for (const p of mentionPosts) if (names(p.content) && !seenPosts.has(p.id)) {
    events.push({ ...base, kind: 'mention', at: p.createdAt, space: p.space, actor: { name: p.author.name, viaAi: p.viaAi }, postId: p.id, excerpt: clip(p.content) });
  }
  for (const c of mentionComments) if (names(c.content) && !seenComments.has(c.id)) {
    events.push({ ...base, kind: 'mention', at: c.createdAt, space: c.post.space, actor: { name: c.author.name, viaAi: c.viaAi }, postId: c.postId, commentId: c.id, excerpt: clip(c.content) });
  }
  for (const p of answered) events.push({ ...base, kind: 'answer_accepted', at: p.answeredAt!, space: p.space, actor: { name: p.author.name, viaAi: false }, postId: p.id, commentId: p.answerId, excerpt: clip(p.content) });
  for (const t of tasks) {
    const due = t.dueAt ? ` (hạn ${t.dueAt.toISOString().slice(0, 10)})` : '';
    events.push({ ...base, kind: 'task_assigned', at: t.updatedAt, space: t.space, actor: t.createdBy ? { name: t.createdBy.name, viaAi: t.viaAi } : null, taskId: t.id, excerpt: clip(`${t.title}${due}`) });
  }

  events.sort((a, b) => a.at.getTime() - b.at.getTime());
  const shown = events.slice(0, limit);
  const more = events.length > shown.length;
  return { events: shown, more, nextSince: more ? shown[shown.length - 1].at : now };
}
