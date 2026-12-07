import 'server-only';

import { randomBytes } from 'node:crypto';
import { cache } from 'react';
import { NotificationType, type Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { slugify } from '@/lib/slugify';
import { allowApiRequest } from '@/lib/rate-limit';
import { createNotificationAction } from '@/lib/notifications';
import { isStoredImageUrl } from '@/lib/image-store';
import { FEED_LIMITS, RESERVED_FEED_SLUGS } from '../lib/limits';
import { extractMentions } from '../lib/mentions';
import { extractHashtags, tagSlug } from '../lib/hashtags';
import { withPreviews, type LinkPreview } from './link-preview';
import { POLL_SELECT, choicesOf, cleanPoll, pollCreate, pollViews, type FeedPollView, type PollInput } from './polls';

/*
 * Cộng đồng (/community): a place to ask and answer, and to work as a team, with one's AI. Its posts (questions first)
 * live in channels and groups. Who may read and post is decided here, once, for the web pages,
 * the server actions and the MCP tools alike.
 * - A channel (made by an admin) is read by anyone; any active member posts.
 * - A group (made by a member) is read and posted to by its members only.
 * Hidden posts and comments (status HIDDEN/SPAM) are shown only to their author and to admins.
 */

export type FeedUser = { id: string; role?: string | null } | null;
type Fail = { ok: false; error: string };

const isAdmin = (u: FeedUser) => u?.role === 'ADMIN';

/** The spaces this person may read: every live channel, and the groups they belong to. */
export function readableSpaces(user: FeedUser): Prisma.FeedSpaceWhereInput {
  return {
    archived: false,
    OR: [
      { kind: 'CHANNEL' },
      ...(user ? [{ kind: 'GROUP' as const, members: { some: { userId: user.id } } }] : []),
    ],
  };
}

const spaceSelect = {
  id: true, slug: true, name: true, description: true, icon: true, coverImage: true, kind: true, ownerId: true, order: true,
  _count: { select: { members: true, posts: { where: { status: 'VISIBLE', event: null } } } },
} satisfies Prisma.FeedSpaceSelect;
export type FeedSpaceInfo = Prisma.FeedSpaceGetPayload<{ select: typeof spaceSelect }>;

/**
 * Channels (each saying whether this person follows it), then the groups they are in, for the sidebar and the composer.
 * The groups come most recently active first (their newest post, else when they were made), so a long list keeps the
 * live ones on top.
 */
export async function listSpaces(user: FeedUser) {
  const [spaces, mine] = await Promise.all([
    db.feedSpace.findMany({
      where: readableSpaces(user), orderBy: [{ order: 'asc' }, { name: 'asc' }],
      select: { ...spaceSelect, createdAt: true, posts: { where: { status: 'VISIBLE' }, orderBy: { createdAt: 'desc' }, take: 1, select: { createdAt: true } } },
    }),
    user ? db.feedMember.findMany({ where: { userId: user.id }, select: { spaceId: true } }) : [],
  ]);
  const followed = new Set(mine.map(m => m.spaceId));
  return {
    channels: spaces.filter(s => s.kind === 'CHANNEL').map(s => ({ ...s, followed: followed.has(s.id) })),
    groups: spaces.filter(s => s.kind === 'GROUP')
      .sort((a, b) => (b.posts[0]?.createdAt ?? b.createdAt).getTime() - (a.posts[0]?.createdAt ?? a.createdAt).getTime()),
  };
}

/** A space by slug, if this person may read it, with their place in it. */
export async function getSpace(slug: string, user: FeedUser) {
  const space = await db.feedSpace.findFirst({ where: { slug, ...readableSpaces(user) }, select: { ...spaceSelect, inviteCode: true } });
  if (!space) return null;
  const member = user ? await db.feedMember.findUnique({ where: { spaceId_userId: { spaceId: space.id, userId: user.id } }, select: { role: true } }) : null;
  const owner = !!user && (space.ownerId === user.id || member?.role === 'OWNER');
  // Only a group's owner sees its invite code.
  return { ...space, inviteCode: owner ? space.inviteCode : null, isMember: !!member, isOwner: owner };
}

const postSelect = (viewerId?: string) => ({
  id: true, content: true, images: true, viaAi: true, aiClient: true, status: true, createdAt: true, question: true, event: true,
  author: { select: { id: true, name: true, username: true, image: true } },
  // A question's chosen answer, pinned under it.
  answer: { select: { id: true, content: true, status: true, viaAi: true, aiClient: true, author: { select: { id: true, name: true, username: true, image: true } } } },
  space: { select: { slug: true, name: true, icon: true, kind: true } },
  poll: POLL_SELECT,
  _count: { select: { likes: true, comments: { where: { status: 'VISIBLE' as const } } } },
  // The newest comment, shown under the post so the conversation is visible without opening it.
  comments: {
    where: { status: 'VISIBLE' as const }, orderBy: { createdAt: 'desc' as const }, take: 1,
    select: { content: true, viaAi: true, aiClient: true, author: { select: { name: true, image: true } } },
  },
  ...(viewerId ? { likes: { where: { userId: viewerId }, select: { userId: true } } } : {}),
}) satisfies Prisma.FeedPostSelect;

export type FeedPostView = {
  id: string; content: string; images: string[]; viaAi: boolean; aiClient: string | null; hidden: boolean; createdAt: string;
  author: { id: string; name: string | null; username: string | null; image: string | null };
  space: { slug: string; name: string; icon: string | null; kind: 'CHANNEL' | 'GROUP' };
  likes: number; comments: number; liked: boolean; canDelete: boolean;
  lastComment: { content: string; viaAi: boolean; aiClient: string | null; author: { name: string | null; image: string | null } } | null;
  /** A question (Hỏi đáp): its author picks a comment as the answer. */
  question: boolean;
  /** The chosen answer, when it is still visible. */
  answer: { id: string; content: string; viaAi: boolean; aiClient: string | null; author: { id: string; name: string | null; username: string | null; image: string | null } } | null;
  /** The reader may choose or change the answer (the asker, or an admin). */
  canAnswer: boolean;
  /** The card of the first Lenote link in it (an article, a term…), when the reader may open that page. */
  preview: LinkPreview | null;
  /** Not a post but something that happened: "JOINED" (its author joined the group), shown as one line. */
  event: 'JOINED' | null;
  /** Its poll (Bình chọn), as this reader sees it. */
  poll: FeedPollView | null;
};

type PostRow = Prisma.FeedPostGetPayload<{ select: ReturnType<typeof postSelect> }> & { likes?: { userId: string }[] };

function toView(p: PostRow, user: FeedUser): FeedPostView {
  return {
    id: p.id, content: p.content, images: p.images, viaAi: p.viaAi, aiClient: p.aiClient, hidden: p.status !== 'VISIBLE',
    createdAt: p.createdAt.toISOString(), author: p.author, space: p.space,
    likes: p._count.likes, comments: p._count.comments, liked: !!p.likes?.length,
    canDelete: !!user && (p.author.id === user.id || isAdmin(user)),
    lastComment: p.comments[0] ?? null,
    question: p.question,
    answer: p.answer && p.answer.status === 'VISIBLE'
      ? { id: p.answer.id, content: p.answer.content, viaAi: p.answer.viaAi, aiClient: p.answer.aiClient, author: p.answer.author } : null,
    canAnswer: p.question && !!user && (p.author.id === user.id || isAdmin(user)),
    preview: null,
    event: p.event === 'JOINED' ? 'JOINED' : null,
    poll: null,
  };
}

/** The views of these rows for this reader: their polls counted, their link cards found. */
async function views(rows: PostRow[], user: FeedUser): Promise<FeedPostView[]> {
  const polls = rows.flatMap(r => (r.poll ? [r.poll] : []));
  const counted = await pollViews(polls, new Map(rows.flatMap(r => (r.poll ? [[r.poll.id, r.author.id] as const] : []))), user);
  const out = rows.map(r => ({ ...toView(r, user), poll: r.poll ? counted.get(r.poll.id) ?? null : null }));
  return withPreviews(out, readableSpaces(user));
}

/** Newest posts first, in one space or in every space this person reads. `before` is the last post id of the previous page. */
export async function listPosts(opts: { user: FeedUser; spaceId?: string; before?: string; take?: number; tag?: string; authorId?: string; q?: string; after?: Date; open?: boolean; solved?: boolean }) {
  const take = Math.min(opts.take ?? FEED_LIMITS.pageSize, 50);
  const rows = await db.feedPost.findMany({
    where: {
      space: readableSpaces(opts.user),
      ...(opts.spaceId && { spaceId: opts.spaceId }),
      ...(opts.tag && { tags: { has: tagSlug(opts.tag) } }),
      // A member's own list holds what they wrote, not that they joined a group.
      ...(opts.authorId && { authorId: opts.authorId, event: null }),
      ...(opts.q && { content: { contains: opts.q.slice(0, 100), mode: 'insensitive' as const } }),
      // Only posts newer than this (the "N bài mới" check).
      ...(opts.after && { createdAt: { gt: opts.after } }),
      // "Cần lời giải": questions nobody has answered to the asker's liking yet.
      ...(opts.open && { question: true, answerId: null }),
      // "Đã có lời giải": questions whose asker chose an answer, the community's knowledge.
      ...(opts.solved && !opts.open && { question: true, answerId: { not: null } }),
      // Admins see hidden posts too, marked, to bring them back.
      ...(!isAdmin(opts.user) && { OR: [{ status: 'VISIBLE' }, ...(opts.user ? [{ authorId: opts.user.id }] : [])] }),
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: take + 1,
    ...(opts.before && { cursor: { id: opts.before }, skip: 1 }),
    select: postSelect(opts.user?.id),
  });
  return { posts: await views(rows.slice(0, take), opts.user), more: rows.length > take };
}

/**
 * How lively the community is: members, this week's posts (and how many by AI), the questions of the last 30 days and
 * how many of them found an answer, and who posted most this week.
 */
export const communityPulse = cache(async (userId: string | null, role: string | null) => {
  const user: FeedUser = userId ? { id: userId, role } : null;
  const since = new Date(Date.now() - 7 * 86400_000);
  const where = { status: 'VISIBLE' as const, event: null, space: readableSpaces(user), createdAt: { gte: since } };
  const asked = { status: 'VISIBLE' as const, event: null, question: true, space: readableSpaces(user), createdAt: { gte: new Date(Date.now() - 30 * 86400_000) } };
  const [members, posts, aiPosts, questions, solved, top] = await Promise.all([
    db.user.count({ where: { status: 'ACTIVE' } }),
    db.feedPost.count({ where }),
    db.feedPost.count({ where: { ...where, viaAi: true } }),
    db.feedPost.count({ where: asked }),
    db.feedPost.count({ where: { ...asked, answerId: { not: null } } }),
    db.feedPost.groupBy({ by: ['authorId'], where, _count: { _all: true }, orderBy: { _count: { authorId: 'desc' } }, take: 5 }),
  ]);
  const people = top.length
    ? await db.user.findMany({ where: { id: { in: top.map(t => t.authorId) } }, select: { id: true, name: true, username: true, image: true } })
    : [];
  const active = top.flatMap(t => {
    const u = people.find(p => p.id === t.authorId);
    return u ? [{ ...u, posts: t._count._all }] : [];
  });
  return { members, posts, aiPosts, questions, solved, active };
});
export type CommunityPulse = Awaited<ReturnType<typeof communityPulse>>;

/** A member's own corner of the community: what they posted, and the likes and comments (from others) it drew. */
export async function myFeedStats(userId: string) {
  const mine = { authorId: userId, status: 'VISIBLE' as const, event: null };
  const [posts, likes, comments, aiPosts] = await Promise.all([
    db.feedPost.count({ where: mine }),
    db.feedPostLike.count({ where: { post: mine, userId: { not: userId } } }),
    db.feedComment.count({ where: { post: mine, authorId: { not: userId }, status: 'VISIBLE' } }),
    db.feedPost.count({ where: { ...mine, viaAi: true } }),
  ]);
  return { posts, likes, comments, aiPosts };
}

/** How many posts the reader can see carry a hashtag, and how many of them in the last week. */
export async function tagStats(user: FeedUser, tag: string) {
  const where = { status: 'VISIBLE' as const, space: readableSpaces(user), tags: { has: tagSlug(tag) } };
  const [posts, week] = await Promise.all([
    db.feedPost.count({ where }),
    db.feedPost.count({ where: { ...where, createdAt: { gte: new Date(Date.now() - 7 * 86400_000) } } }),
  ]);
  return { posts, week };
}

/** The hashtags most used in the last two weeks, with how many posts carry each. */
export const trendingTags = cache(async (userId: string | null, role: string | null, take = 8) => {
  const user: FeedUser = userId ? { id: userId, role } : null;
  const rows = await db.feedPost.findMany({
    where: { status: 'VISIBLE', space: readableSpaces(user), createdAt: { gte: new Date(Date.now() - 14 * 86400_000) }, NOT: { tags: { isEmpty: true } } },
    select: { tags: true }, orderBy: { createdAt: 'desc' }, take: 500,
  });
  const counts = new Map<string, number>();
  for (const r of rows) for (const t of r.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, take).map(([tag, posts]) => ({ tag, posts }));
});

/**
 * Questions waiting for help, for the "Cần giúp" rail: not answered yet, of the last 30 days, the newest day first and,
 * within a day, the least discussed first, so a question nobody has touched comes up.
 */
export async function openQuestions(user: FeedUser, take = 5) {
  const rows = await db.feedPost.findMany({
    where: {
      status: 'VISIBLE', event: null, question: true, answerId: null, space: readableSpaces(user),
      createdAt: { gte: new Date(Date.now() - 30 * 86400_000) },
    },
    orderBy: { createdAt: 'desc' }, take: take * 4,
    select: {
      id: true, content: true, viaAi: true, aiClient: true, createdAt: true,
      author: { select: { name: true, image: true } },
      space: { select: { name: true, icon: true } },
      _count: { select: { comments: { where: { status: 'VISIBLE' } } } },
    },
  });
  const day = (d: Date) => d.toISOString().slice(0, 10);
  return rows
    .sort((a, b) => day(b.createdAt).localeCompare(day(a.createdAt)) || a._count.comments - b._count.comments)
    .slice(0, take)
    .map(r => ({ id: r.id, content: r.content, viaAi: r.viaAi, aiClient: r.aiClient, author: r.author, space: r.space, comments: r._count.comments }));
}
export type OpenQuestion = Awaited<ReturnType<typeof openQuestions>>[number];

/** Who solved most questions of others in the last 30 days (their comment was chosen as the answer), for the rail. */
export const topHelpers = cache(async (userId: string | null, role: string | null, take = 5) => {
  const user: FeedUser = userId ? { id: userId, role } : null;
  const answers = await db.feedComment.findMany({
    where: {
      status: 'VISIBLE',
      answerOf: { status: 'VISIBLE', space: readableSpaces(user), answeredAt: { gte: new Date(Date.now() - 30 * 86400_000) } },
    },
    select: { authorId: true, viaAi: true, answerOf: { select: { authorId: true } } },
    take: 1000,
  });
  const counts = new Map<string, { solved: number; viaAi: number }>();
  for (const a of answers) {
    // Answering one's own question is fine, but it is not helping someone else.
    if (a.answerOf?.authorId === a.authorId) continue;
    const c = counts.get(a.authorId) ?? { solved: 0, viaAi: 0 };
    c.solved++;
    if (a.viaAi) c.viaAi++;
    counts.set(a.authorId, c);
  }
  const top = [...counts].sort((a, b) => b[1].solved - a[1].solved).slice(0, take);
  if (!top.length) return [];
  const people = await db.user.findMany({ where: { id: { in: top.map(t => t[0]) }, status: 'ACTIVE' }, select: { id: true, name: true, username: true, image: true } });
  return top.flatMap(([id, c]) => { const u = people.find(p => p.id === id); return u ? [{ ...u, ...c }] : []; });
});
export type Helper = Awaited<ReturnType<typeof topHelpers>>[number];

/** A post this person may read: in a space they read, and visible unless they wrote it or are an admin (as getPost). */
function readablePost(user: FeedUser): Prisma.FeedPostWhereInput {
  return {
    space: readableSpaces(user),
    ...(!isAdmin(user) && { OR: [{ status: 'VISIBLE' as const }, ...(user ? [{ authorId: user.id }] : [])] }),
  };
}

export async function getPost(id: string, user: FeedUser) {
  const p = await db.feedPost.findFirst({ where: { id, space: readableSpaces(user) }, select: postSelect(user?.id) });
  if (!p) return null;
  if (p.status !== 'VISIBLE' && !isAdmin(user) && p.author.id !== user?.id) return null;
  return (await views([p], user))[0];
}

export type FeedCommentView = {
  id: string; content: string; viaAi: boolean; aiClient: string | null; createdAt: string; canDelete: boolean;
  /** The top comment this one replies to; null for a top comment. */
  parentId: string | null;
  /** On a post with a poll: what its author chose (option labels), so a comment reads with its vote. */
  choice?: string[];
  author: { id: string; name: string | null; username: string | null; image: string | null };
};

const COMMENT_SELECT = {
  id: true, content: true, viaAi: true, aiClient: true, createdAt: true, parentId: true,
  author: { select: { id: true, name: true, username: true, image: true } },
} as const;

/** The most comments one post shows. Past it, the oldest go first; a thread's top comment and the answer always stay. */
const MAX_COMMENTS = 500;

/**
 * A post's comments, oldest first. A long conversation keeps its newest MAX_COMMENTS (what was just said is what people
 * come for), plus the top comment of every thread kept, so no reply hangs without its thread, and the chosen answer.
 */
export async function listComments(postId: string, user: FeedUser): Promise<FeedCommentView[]> {
  // The post itself must be readable: a hidden post's comments are its author's and the admins' only, like the post.
  const where: Prisma.FeedCommentWhereInput = { postId, post: readablePost(user), ...(!isAdmin(user) && { status: 'VISIBLE' }) };
  const rows = await db.feedComment.findMany({ where, orderBy: { createdAt: 'desc' }, take: MAX_COMMENTS, select: COMMENT_SELECT });
  if (rows.length === MAX_COMMENTS) {
    const have = new Set(rows.map(r => r.id));
    const answerId = (await db.feedPost.findUnique({ where: { id: postId }, select: { answerId: true } }))?.answerId;
    const missing = [...new Set([...rows.flatMap(r => (r.parentId ? [r.parentId] : [])), ...(answerId ? [answerId] : [])])].filter(id => !have.has(id));
    if (missing.length) rows.push(...await db.feedComment.findMany({ where: { ...where, id: { in: missing } }, select: COMMENT_SELECT }));
  }
  rows.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
  const choices = await choicesOf(postId, rows.map(r => r.author.id));
  return rows.map(c => ({
    ...c, createdAt: c.createdAt.toISOString(), canDelete: !!user && (c.author.id === user.id || isAdmin(user)),
    ...(choices.has(c.author.id) && { choice: choices.get(c.author.id) }),
  }));
}

/** A space this person may post to, by id or slug. */
export async function postableSpace(ref: string, user: { id: string; role?: string | null }) {
  const space = await db.feedSpace.findFirst({
    // AND, not a spread: readableSpaces has an OR of its own, which would replace this one.
    where: { AND: [{ OR: [{ id: ref }, { slug: ref }] }, readableSpaces(user)] },
    select: { id: true, slug: true, name: true, kind: true },
  });
  return space;
}

/** Image URLs a post may show: files Lenote stores, never outside links. */
export function cleanImages(images: unknown): string[] | null {
  if (images == null) return [];
  if (!Array.isArray(images)) return null;
  const out = images.filter((u): u is string => typeof u === 'string' && isStoredImageUrl(u));
  return out.length === images.length ? out.slice(0, FEED_LIMITS.images) : null;
}

/**
 * Tells the members @mentioned in a post or comment, when they can read where it was written (a group's mentions reach
 * only its members). `skip`: people already told about it some other way, and the writer.
 */
async function notifyMentions(input: { content: string; postId: string; actor: string | null; what: 'bài viết' | 'bình luận'; skip: (string | undefined)[] }) {
  const names = extractMentions(input.content);
  if (!names.length) return;
  const people = await db.user.findMany({
    where: { username: { in: names, mode: 'insensitive' }, status: 'ACTIVE', id: { notIn: input.skip.filter((x): x is string => !!x) } },
    select: { id: true, role: true },
  });
  for (const u of people) {
    const sees = await db.feedPost.count({ where: { id: input.postId, space: readableSpaces({ id: u.id, role: u.role }) } });
    if (!sees) continue;
    void createNotificationAction(u.id, NotificationType.MENTION, `${input.actor ?? 'Ai đó'} nhắc đến bạn trong một ${input.what} trên Cộng đồng`, {
      message: input.content.slice(0, 140), link: `/community/post/${input.postId}`, email: 'replies',
    });
  }
}

export async function createPost(input: {
  author: { id: string; name?: string | null; role?: string | null }; space: string; content: string; images?: string[]; viaAi?: boolean; aiClient?: string;
  /** Ask a question: the author can then choose a comment as its answer. */
  question?: boolean;
  /** A poll under it (Bình chọn): its options, one or several choices, whether members' AIs may vote, how many days. */
  poll?: PollInput | null;
}): Promise<{ ok: true; id: string; space: { slug: string; name: string } } | Fail> {
  const content = input.content.trim();
  if (!content && !input.images?.length) return { ok: false, error: 'Bài viết đang trống.' };
  const poll = cleanPoll(input.poll);
  if (typeof poll === 'string') return { ok: false, error: poll };
  if (poll && !content) return { ok: false, error: 'Hãy viết câu hỏi của bình chọn.' };
  if (content.length > FEED_LIMITS.post) return { ok: false, error: `Bài viết tối đa ${FEED_LIMITS.post} ký tự.` };
  const images = cleanImages(input.images);
  if (!images) return { ok: false, error: 'Ảnh không hợp lệ: chỉ dùng ảnh đã tải lên Lenote.' };
  const space = await postableSpace(input.space, input.author);
  if (!space) return { ok: false, error: 'Không tìm thấy kênh hoặc nhóm này, hoặc bạn chưa tham gia nhóm.' };
  if (!(await allowApiRequest('feed-post', input.author.id, FEED_LIMITS.postsPerHour, 60 * 60_000))) {
    return { ok: false, error: 'Bạn đăng hơi nhiều trong một giờ. Thử lại sau nhé.' };
  }
  const post = await db.feedPost.create({
    data: { spaceId: space.id, authorId: input.author.id, content, images, tags: extractHashtags(content), question: !!input.question, viaAi: !!input.viaAi, aiClient: input.viaAi ? input.aiClient?.slice(0, 40) || 'AI' : null, ...(poll && { poll: { create: pollCreate(poll) } }) },
    select: { id: true },
  });
  const actor = input.author.name ?? (await db.user.findUnique({ where: { id: input.author.id }, select: { name: true } }))?.name ?? null;
  void notifyMentions({ content, postId: post.id, actor, what: 'bài viết', skip: [input.author.id] }).catch(() => {});
  return { ok: true, id: post.id, space: { slug: space.slug, name: space.name } };
}

export async function deletePost(id: string, user: { id: string; role?: string | null }): Promise<{ ok: true } | Fail> {
  const p = await db.feedPost.findUnique({ where: { id }, select: { authorId: true } });
  if (!p || (p.authorId !== user.id && !isAdmin(user))) return { ok: false, error: 'Không xoá được bài này.' };
  await db.feedPost.delete({ where: { id } });
  return { ok: true };
}

/**
 * Chooses (or, with null, takes back) the answer to a question: only its asker, or an admin, and only a visible comment
 * of that post. Choosing marks the question solved and tells the comment's author (not when one answers oneself).
 * A post that was not asked as a question becomes one, so an asker who forgot the switch can still mark it.
 */
export async function setAnswer(postId: string, commentId: string | null, user: { id: string; role?: string | null }): Promise<{ ok: true } | Fail> {
  const post = await db.feedPost.findFirst({ where: { id: postId, space: readableSpaces(user) }, select: { authorId: true, answerId: true, content: true } });
  if (!post || (post.authorId !== user.id && !isAdmin(user))) return { ok: false, error: 'Chỉ người hỏi mới chọn được lời giải.' };
  if (commentId === null) {
    await db.feedPost.update({ where: { id: postId }, data: { answerId: null, answeredAt: null } });
    return { ok: true };
  }
  const c = await db.feedComment.findFirst({ where: { id: commentId, postId, status: 'VISIBLE' }, select: { authorId: true } });
  if (!c) return { ok: false, error: 'Không tìm thấy bình luận này.' };
  if (post.answerId === commentId) return { ok: true };
  await db.feedPost.update({ where: { id: postId }, data: { answerId: commentId, answeredAt: new Date(), question: true } });
  if (c.authorId !== post.authorId) {
    const asker = await db.user.findUnique({ where: { id: user.id }, select: { name: true } });
    void createNotificationAction(c.authorId, NotificationType.ANSWER_ACCEPTED, `${asker?.name ?? 'Người hỏi'} chọn bình luận của bạn làm lời giải trên Cộng đồng`, {
      message: post.content.slice(0, 140), link: `/community/post/${postId}`, email: 'replies',
    }).catch(() => {});
  }
  return { ok: true };
}

/** Tells a post's author someone liked it: once per person and post, so liking again after an unlike sends nothing. */
async function notifyLike(postId: string, authorId: string, likerId: string, joined = false) {
  if (authorId === likerId) return;
  const liker = await db.user.findUnique({ where: { id: likerId }, select: { name: true } });
  // A heart on "X đã tham gia nhóm" is a welcome.
  const title = joined ? `${liker?.name ?? 'Ai đó'} chào mừng bạn vào nhóm 👋` : `${liker?.name ?? 'Ai đó'} thích bài của bạn trên Cộng đồng`;
  const link = `/community/post/${postId}`;
  if (await db.notification.findFirst({ where: { userId: authorId, type: NotificationType.LIKE, link, title }, select: { id: true } })) return;
  await createNotificationAction(authorId, NotificationType.LIKE, title, { link, email: 'likes' });
}

export async function toggleLike(postId: string, user: { id: string; role?: string | null }): Promise<{ ok: true; liked: boolean; count: number } | Fail> {
  // Only that the post is there and readable (same rule as getPost), without building its view.
  const post = await db.feedPost.findFirst({ where: { id: postId, ...readablePost(user) }, select: { authorId: true, event: true } });
  if (!post) return { ok: false, error: 'Không tìm thấy bài.' };
  // deleteMany / skipDuplicates: two quick clicks race to the same row, and neither may throw (P2025, P2002).
  const removed = await db.feedPostLike.deleteMany({ where: { userId: user.id, postId } });
  let liked = false;
  if (removed.count === 0) {
    const made = await db.feedPostLike.createMany({ data: [{ userId: user.id, postId }], skipDuplicates: true });
    liked = true;
    // Only the click that made the heart tells the author (notifyLike also sends once per person and post).
    if (made.count > 0) void notifyLike(postId, post.authorId, user.id, post.event === 'JOINED').catch(() => {});
  }
  return { ok: true, liked, count: await db.feedPostLike.count({ where: { postId } }) };
}

export async function createComment(input: {
  author: { id: string; name: string | null; role?: string | null }; postId: string; content: string; viaAi?: boolean; aiClient?: string;
  /** The id of a comment on the same post this one answers. It hangs under that thread's top comment, and its author is notified. */
  replyTo?: string;
}): Promise<{ ok: true; comment: FeedCommentView } | Fail> {
  let content = input.content.trim();
  if (!content) return { ok: false, error: 'Bình luận đang trống.' };
  const post = await getPost(input.postId, input.author);
  if (!post || post.hidden) return { ok: false, error: 'Không tìm thấy bài.' };
  let repliedTo: { authorId: string } | null = null;
  let parentId: string | null = null;
  if (input.replyTo) {
    const parent = await db.feedComment.findFirst({
      where: { id: input.replyTo, postId: post.id, status: 'VISIBLE' },
      select: { id: true, parentId: true, authorId: true, author: { select: { username: true } } },
    });
    if (!parent) return { ok: false, error: 'Không tìm thấy bình luận cần trả lời trong bài này.' };
    repliedTo = { authorId: parent.authorId };
    // One level deep: a reply to a reply joins the same thread and names whom it answers.
    parentId = parent.parentId ?? parent.id;
    const handle = parent.author.username;
    if (parent.parentId && handle && parent.authorId !== input.author.id && !content.toLowerCase().startsWith(`@${handle}`.toLowerCase())) {
      content = `@${handle} ${content}`;
    }
  }
  if (content.length > FEED_LIMITS.comment) return { ok: false, error: `Bình luận tối đa ${FEED_LIMITS.comment} ký tự.` };
  if (!(await allowApiRequest('feed-comment', input.author.id, FEED_LIMITS.commentsPerHour, 60 * 60_000))) {
    return { ok: false, error: 'Bạn bình luận hơi nhiều trong một giờ. Thử lại sau nhé.' };
  }
  const c = await db.feedComment.create({
    data: { postId: post.id, parentId, authorId: input.author.id, content, viaAi: !!input.viaAi, aiClient: input.viaAi ? input.aiClient?.slice(0, 40) || 'AI' : null },
    select: COMMENT_SELECT,
  });
  const link = `/community/post/${post.id}`;
  if (repliedTo && repliedTo.authorId !== input.author.id) {
    void createNotificationAction(repliedTo.authorId, NotificationType.COMMENT_REPLY, `${input.author.name ?? 'Ai đó'} trả lời bình luận của bạn trên Cộng đồng`, {
      message: content.slice(0, 140), link, email: 'replies',
    });
  }
  void notifyMentions({ content, postId: post.id, actor: input.author.name, what: 'bình luận', skip: [input.author.id, post.author.id, repliedTo?.authorId] }).catch(() => {});
  if (post.author.id !== input.author.id && post.author.id !== repliedTo?.authorId) {
    void createNotificationAction(post.author.id, NotificationType.COMMENT_REPLY, `${input.author.name ?? 'Ai đó'} bình luận bài của bạn trên Cộng đồng`, {
      message: content.slice(0, 140), link, email: 'replies',
    });
  }
  return { ok: true, comment: { ...c, createdAt: c.createdAt.toISOString(), canDelete: true } };
}

export async function deleteComment(id: string, user: { id: string; role?: string | null }): Promise<{ ok: true } | Fail> {
  const c = await db.feedComment.findUnique({ where: { id }, select: { authorId: true, post: { select: { authorId: true } } } });
  // The comment's author, the post's author (it's their thread) and admins may remove a comment.
  if (!c || (c.authorId !== user.id && c.post.authorId !== user.id && !isAdmin(user))) return { ok: false, error: 'Không xoá được bình luận này.' };
  await db.feedComment.delete({ where: { id } });
  return { ok: true };
}

/** A slug for a new space: from its name, unique, and clear of the feed's own paths. */
export async function uniqueSpaceSlug(name: string) {
  const base = slugify(name).slice(0, 48) || 'nhom';
  let slug = RESERVED_FEED_SLUGS.has(base) ? `${base}-1` : base;
  for (let i = 2; await db.feedSpace.findUnique({ where: { slug }, select: { id: true } }); i++) slug = `${base}-${i}`;
  return slug;
}

export const newInviteCode = () => randomBytes(9).toString('base64url');
