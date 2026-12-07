'use server';

import { revalidatePath } from 'next/cache';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import * as feed from '../server/community';
import * as spaces from '../server/spaces';
import * as polls from '../server/polls';
import { WEB_POSTING } from '../lib/ui';
import { previewOf } from '../server/link-preview';

/*
 * The feed's server actions, for the web pages. Each reads the member from the database (a session's role may be stale,
 * an account may have been locked) and hands over to server/community.ts and server/spaces.ts, which the MCP tools share.
 */

type Me = { id: string; name: string | null; role: string };

async function me(): Promise<Me | null> {
  const id = (await auth())?.user?.id;
  if (!id) return null;
  const u = await db.user.findUnique({ where: { id }, select: { id: true, name: true, role: true, status: true } });
  return u && u.status === 'ACTIVE' ? { id: u.id, name: u.name, role: u.role } : null;
}

const SIGN_IN = { ok: false as const, error: 'Vui lòng đăng nhập.' };

export async function loadPostsAction(opts: { space?: string; before?: string; tag?: string; mine?: boolean; q?: string; open?: boolean; solved?: boolean }) {
  const user = await me();
  if (opts.mine && !user) return { posts: [], more: false };
  let spaceId: string | undefined;
  if (opts.space) {
    const s = await feed.getSpace(opts.space, user);
    if (!s) return { posts: [], more: false };
    spaceId = s.id;
  }
  return feed.listPosts({ user, spaceId, before: opts.before, tag: opts.tag, q: opts.q, open: opts.open, solved: opts.solved, authorId: opts.mine ? user?.id : undefined });
}

/** Posts written since `afterId` (the newest one on screen), for the feed's "N bài mới" button. Same filters as the list. */
export async function newerPostsAction(opts: { space?: string; tag?: string; mine?: boolean; q?: string; open?: boolean; solved?: boolean; afterId: string }) {
  const user = await me();
  if (opts.mine && !user) return { posts: [] };
  const anchor = await db.feedPost.findUnique({ where: { id: opts.afterId }, select: { createdAt: true } });
  if (!anchor) return { posts: [] };
  let spaceId: string | undefined;
  if (opts.space) {
    const s = await feed.getSpace(opts.space, user);
    if (!s) return { posts: [] };
    spaceId = s.id;
  }
  const r = await feed.listPosts({ user, spaceId, tag: opts.tag, q: opts.q, open: opts.open, solved: opts.solved, authorId: opts.mine ? user?.id : undefined, after: anchor.createdAt, take: 20 });
  return { posts: r.posts };
}

export async function createPostAction(input: { space: string; content: string; images?: string[]; question?: boolean; poll?: polls.PollInput | null }) {
  if (!WEB_POSTING) return { ok: false as const, error: 'Tạm thời chỉ đăng bài qua AI (Lenote MCP).' };
  const u = await me();
  if (!u) return SIGN_IN;
  const res = await feed.createPost({ author: u, ...input });
  if (!res.ok) return res;
  const post = await feed.getPost(res.id, u);
  revalidatePath('/community');
  return { ok: true as const, post };
}

/** The asker chooses a comment as the answer to their question, or (null) takes the choice back. */
export async function setAnswerAction(postId: string, commentId: string | null) {
  const u = await me();
  if (!u) return SIGN_IN;
  const res = await feed.setAnswer(postId, commentId, u);
  if (res.ok) revalidatePath('/community');
  return res;
}

export async function deletePostAction(id: string) {
  const u = await me();
  if (!u) return SIGN_IN;
  const res = await feed.deletePost(id, u);
  if (res.ok) revalidatePath('/community');
  return res;
}

export async function hidePostAction(id: string, hidden: boolean) {
  const u = await me();
  if (u?.role !== 'ADMIN') return { ok: false as const, error: 'Chỉ admin ẩn bài.' };
  const r = await db.feedPost.updateMany({ where: { id: typeof id === 'string' ? id : '' }, data: { status: hidden ? 'HIDDEN' : 'VISIBLE' } });
  if (r.count === 0) return { ok: false as const, error: 'Không tìm thấy bài.' };
  revalidatePath('/community');
  return { ok: true as const };
}

export async function toggleFeedLikeAction(postId: string) {
  const u = await me();
  if (!u) return SIGN_IN;
  return feed.toggleLike(postId, u);
}

export async function listFeedCommentsAction(postId: string) {
  return feed.listComments(postId, await me());
}

export async function createFeedCommentAction(postId: string, content: string, replyTo?: string) {
  const u = await me();
  if (!u) return SIGN_IN;
  return feed.createComment({ author: u, postId, content, replyTo });
}

export async function deleteFeedCommentAction(id: string) {
  const u = await me();
  if (!u) return SIGN_IN;
  return feed.deleteComment(id, u);
}

export async function createGroupAction(input: spaces.SpaceInput) {
  const u = await me();
  if (!u) return SIGN_IN;
  const res = await spaces.createGroup(u, input);
  if (res.ok) revalidatePath('/community', 'layout');
  return res;
}

export async function createChannelAction(input: spaces.SpaceInput) {
  const u = await me();
  if (!u) return SIGN_IN;
  const res = await spaces.createChannel(u, input);
  if (res.ok) { revalidatePath('/community', 'layout'); revalidatePath('/admin/feed'); }
  return res;
}

export async function updateSpaceAction(spaceId: string, input: spaces.SpaceInput) {
  const u = await me();
  if (!u) return SIGN_IN;
  const res = await spaces.updateSpace(u, spaceId, input);
  if (res.ok) { revalidatePath('/community', 'layout'); revalidatePath('/admin/feed'); }
  return res;
}

export async function setSpaceCoverAction(spaceId: string, url: string | null) {
  const u = await me();
  if (!u) return SIGN_IN;
  const res = await spaces.setSpaceCover(u, spaceId, url);
  if (res.ok) revalidatePath('/community', 'layout');
  return res;
}

export async function archiveSpaceAction(spaceId: string, archived = true) {
  const u = await me();
  if (!u) return SIGN_IN;
  const res = await spaces.archiveSpace(u, spaceId, archived);
  if (res.ok) { revalidatePath('/community', 'layout'); revalidatePath('/admin/feed'); }
  return res;
}

/** Follows a channel (on) or stops following it: the sidebar lists the channels one follows. */
export async function followChannelAction(spaceId: string, on: boolean) {
  const u = await me();
  if (!u) return SIGN_IN;
  const res = await spaces.followChannel(u, spaceId, on);
  if (res.ok) revalidatePath('/community', 'layout');
  return res;
}

export async function joinGroupAction(code: string) {
  const u = await me();
  if (!u) return SIGN_IN;
  const res = await spaces.joinByCode(u, code);
  if (res.ok) revalidatePath('/community', 'layout');
  return res;
}

export async function leaveGroupAction(spaceId: string) {
  const u = await me();
  if (!u) return SIGN_IN;
  const res = await spaces.leaveGroup(u, spaceId);
  if (res.ok) revalidatePath('/community', 'layout');
  return res;
}

export async function removeMemberAction(spaceId: string, userId: string) {
  const u = await me();
  if (!u) return SIGN_IN;
  return spaces.removeMember(u, spaceId, userId);
}

export async function resetInviteAction(spaceId: string) {
  const u = await me();
  if (!u) return SIGN_IN;
  return spaces.resetInvite(u, spaceId);
}

export async function listMembersAction(spaceId: string) {
  const u = await me();
  if (!u) return [];
  return spaces.listMembers(u, spaceId);
}

/** The card a Lenote link will show under a post, for the composer while the post is being written. */
export async function linkPreviewAction(url: string) {
  if (typeof url !== 'string' || url.length > 500) return null;
  return previewOf(url, feed.readableSpaces(await me()));
}

/** Votes in a post's poll, or changes the vote (an empty list takes it back). */
export async function votePollAction(postId: string, optionIds: string[]) {
  const u = await me();
  if (!u) return SIGN_IN;
  if (!Array.isArray(optionIds) || optionIds.some(o => typeof o !== 'string')) return { ok: false as const, error: 'Lựa chọn không hợp lệ.' };
  return polls.vote(u, postId, optionIds.slice(0, polls.POLL_LIMITS.maxOptions), feed.readableSpaces(u));
}

/** Ends a poll now: its maker, or an admin. */
export async function closePollAction(postId: string) {
  const u = await me();
  if (!u) return SIGN_IN;
  return polls.closePoll(u, postId, feed.readableSpaces(u));
}
