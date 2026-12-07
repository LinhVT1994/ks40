import 'server-only';

import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';

/*
 * Polls on posts (Bình chọn): "Đâu là AI tốt nhất cho xây dựng?" with 2–10 options. Members vote on the web; their AI
 * votes for them over MCP only when the poll's maker allowed it (allowAi), and those votes are marked. One option, or
 * several when the poll says so; a vote can be changed until the poll closes.
 *
 * The split of the votes is shown to those who voted, to the poll's maker and to admins, and to everyone once the poll
 * is closed, so nobody votes with the crowd; before that others see only how many voted.
 */

export const POLL_LIMITS = { minOptions: 2, maxOptions: 10, option: 80, maxDays: 30 } as const;

type Me = { id: string; role?: string | null };
type Fail = { ok: false; error: string };

export type PollInput = { options: string[]; multiple?: boolean; allowAi?: boolean; days?: number | null };

export type FeedPollView = {
  id: string;
  multiple: boolean;
  allowAi: boolean;
  closesAt: string | null;
  closed: boolean;
  /** Each option, with its votes when the reader may see the split (else null). */
  options: { id: string; label: string; votes: number | null }[];
  /** How many people voted (always shown). */
  voters: number;
  /** Votes cast by members' AIs, when the split is shown. */
  aiVotes: number | null;
  /** The reader's own choices (option ids). */
  mine: string[];
  showResults: boolean;
  /** The reader may still vote or change their vote. */
  canVote: boolean;
  /** The reader may close it now (its maker, or an admin). */
  canClose: boolean;
};

/** The poll as written, cleaned: its options trimmed, without repeats; or why it can't be. */
export function cleanPoll(input: PollInput | null | undefined): { options: string[]; multiple: boolean; allowAi: boolean; closesAt: Date | null } | string | null {
  if (!input) return null;
  const seen = new Set<string>();
  const options: string[] = [];
  for (const raw of Array.isArray(input.options) ? input.options : []) {
    const label = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
    if (!label) continue;
    if (label.length > POLL_LIMITS.option) return `Mỗi phương án tối đa ${POLL_LIMITS.option} ký tự.`;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    options.push(label);
  }
  if (options.length < POLL_LIMITS.minOptions) return `Bình chọn cần ít nhất ${POLL_LIMITS.minOptions} phương án khác nhau.`;
  if (options.length > POLL_LIMITS.maxOptions) return `Bình chọn tối đa ${POLL_LIMITS.maxOptions} phương án.`;
  const days = input.days == null ? null : Number(input.days);
  if (days !== null && (!Number.isFinite(days) || days <= 0 || days > POLL_LIMITS.maxDays)) return `Thời hạn từ 1 đến ${POLL_LIMITS.maxDays} ngày.`;
  return { options, multiple: !!input.multiple, allowAi: !!input.allowAi, closesAt: days ? new Date(Date.now() + days * 86400_000) : null };
}

/** The poll's create input for a new post. */
export function pollCreate(p: Exclude<ReturnType<typeof cleanPoll>, string | null>): Prisma.FeedPollCreateWithoutPostInput {
  return {
    multiple: p.multiple, allowAi: p.allowAi, closesAt: p.closesAt,
    options: { create: p.options.map((label, order) => ({ label, order })) },
  };
}

/** What a post's select needs of its poll, to build the view with pollViews. */
export const POLL_SELECT = {
  select: { id: true, multiple: true, allowAi: true, closesAt: true, options: { orderBy: { order: 'asc' as const }, select: { id: true, label: true } } },
} satisfies Prisma.FeedPost$pollArgs;

type PollRow = { id: string; multiple: boolean; allowAi: boolean; closesAt: Date | null; options: { id: string; label: string }[] };

const isClosed = (p: { closesAt: Date | null }) => !!p.closesAt && p.closesAt.getTime() <= Date.now();

/**
 * The views of some polls for one reader, in three queries whatever their number: the votes per option, the voters
 * and AI votes per poll, and the reader's own choices. `owners` maps a poll to its post's author.
 */
export async function pollViews(polls: PollRow[], owners: Map<string, string>, reader: Me | null): Promise<Map<string, FeedPollView>> {
  const out = new Map<string, FeedPollView>();
  if (!polls.length) return out;
  const ids = polls.map(p => p.id);
  const [perOption, perPoll, mine] = await Promise.all([
    db.feedPollVote.groupBy({ by: ['optionId'], where: { pollId: { in: ids } }, _count: { _all: true } }),
    db.$queryRaw<{ pollId: string; voters: bigint; ai: bigint }[]>`
      SELECT "pollId", count(DISTINCT "userId") AS voters, count(*) FILTER (WHERE "viaAi") AS ai
      FROM "FeedPollVote" WHERE "pollId" = ANY(${ids}) GROUP BY "pollId"`,
    reader ? db.feedPollVote.findMany({ where: { pollId: { in: ids }, userId: reader.id }, select: { pollId: true, optionId: true } }) : [],
  ]);
  const votes = new Map(perOption.map(r => [r.optionId, r._count._all]));
  const stats = new Map(perPoll.map(r => [r.pollId, { voters: Number(r.voters), ai: Number(r.ai) }]));
  for (const p of polls) {
    const closed = isClosed(p);
    const my = mine.filter(m => m.pollId === p.id).map(m => m.optionId);
    const owner = !!reader && owners.get(p.id) === reader.id;
    const admin = reader?.role === 'ADMIN';
    const showResults = closed || my.length > 0 || owner || admin;
    const s = stats.get(p.id) ?? { voters: 0, ai: 0 };
    out.set(p.id, {
      id: p.id, multiple: p.multiple, allowAi: p.allowAi, closesAt: p.closesAt?.toISOString() ?? null, closed,
      options: p.options.map(o => ({ id: o.id, label: o.label, votes: showResults ? votes.get(o.id) ?? 0 : null })),
      voters: s.voters, aiVotes: showResults ? s.ai : null, mine: my, showResults,
      canVote: !!reader && !closed, canClose: !closed && (owner || admin),
    });
  }
  return out;
}

/** The poll of a post this reader may read and vote on, with its post's author. */
async function votablePoll(postId: string, me: Me, readable: Prisma.FeedSpaceWhereInput) {
  return db.feedPoll.findFirst({
    where: { postId, post: { status: 'VISIBLE', space: readable } },
    select: { ...POLL_SELECT.select, post: { select: { authorId: true } } },
  });
}

/**
 * Votes, or changes the vote: `optionIds` replaces the reader's choices (empty takes the vote back). Over MCP (`ai`)
 * only when the poll allows it.
 */
export async function vote(me: Me, postId: string, optionIds: string[], readable: Prisma.FeedSpaceWhereInput, ai?: { viaAi: boolean; aiClient?: string | null }):
  Promise<{ ok: true; poll: FeedPollView } | Fail> {
  const poll = await votablePoll(postId, me, readable);
  if (!poll) return { ok: false, error: 'Không tìm thấy bình chọn này.' };
  if (isClosed(poll)) return { ok: false, error: 'Bình chọn đã kết thúc.' };
  if (ai?.viaAi && !poll.allowAi) return { ok: false, error: 'Bình chọn này chỉ nhận phiếu do thành viên tự bấm trên web, không nhận phiếu qua AI.' };
  const chosen = [...new Set(optionIds)];
  if (chosen.some(id => !poll.options.some(o => o.id === id))) return { ok: false, error: 'Phương án không thuộc bình chọn này.' };
  if (!poll.multiple && chosen.length > 1) return { ok: false, error: 'Bình chọn này chỉ chọn một phương án.' };
  await db.$transaction([
    db.feedPollVote.deleteMany({ where: { pollId: poll.id, userId: me.id } }),
    ...(chosen.length ? [db.feedPollVote.createMany({
      data: chosen.map(optionId => ({ pollId: poll.id, optionId, userId: me.id, viaAi: !!ai?.viaAi, aiClient: ai?.viaAi ? ai.aiClient?.slice(0, 40) || 'AI' : null })),
      skipDuplicates: true,
    })] : []),
  ]);
  const view = (await pollViews([poll], new Map([[poll.id, poll.post.authorId]]), me)).get(poll.id)!;
  return { ok: true, poll: view };
}

/** Closes a poll now: its post's author, or an admin. */
export async function closePoll(me: Me, postId: string, readable: Prisma.FeedSpaceWhereInput): Promise<{ ok: true; poll: FeedPollView } | Fail> {
  const poll = await votablePoll(postId, me, readable);
  if (!poll) return { ok: false, error: 'Không tìm thấy bình chọn này.' };
  if (poll.post.authorId !== me.id && me.role !== 'ADMIN') return { ok: false, error: 'Chỉ người tạo bình chọn mới kết thúc được.' };
  const closesAt = new Date();
  if (!isClosed(poll)) await db.feedPoll.update({ where: { id: poll.id }, data: { closesAt } });
  const view = (await pollViews([{ ...poll, closesAt: isClosed(poll) ? poll.closesAt : closesAt }], new Map([[poll.id, poll.post.authorId]]), me)).get(poll.id)!;
  return { ok: true, poll: view };
}

/** What each of these people chose in a post's poll (option labels), to show beside their comments. */
export async function choicesOf(postId: string, userIds: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (!userIds.length) return out;
  const rows = await db.feedPollVote.findMany({
    where: { poll: { postId }, userId: { in: [...new Set(userIds)] } },
    select: { userId: true, option: { select: { label: true, order: true } } },
  });
  for (const r of rows.sort((a, b) => a.option.order - b.option.order)) out.set(r.userId, [...(out.get(r.userId) ?? []), r.option.label]);
  return out;
}
