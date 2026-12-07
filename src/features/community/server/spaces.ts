import 'server-only';

import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { isStoredImageUrl } from '@/lib/image-store';
import { FEED_LIMITS } from '../lib/limits';
import { newInviteCode, uniqueSpaceSlug } from './community';

/*
 * Making and running spaces. Channels (public): any member makes one (a few at most; admins any number) and runs it.
 * Groups: any member makes one and becomes its owner;
 * others join with its invite link; the owner removes members or makes a new link, which turns the old one off.
 */

type Me = { id: string; role?: string | null };
type Fail = { ok: false; error: string };
export type SpaceInput = { name: string; description?: string; icon?: string };

function clean(input: SpaceInput): SpaceInput | string {
  const name = input.name?.trim() ?? '';
  const description = input.description?.trim() || undefined;
  // One emoji (or a short symbol): a few UTF-16 units at most.
  const icon = input.icon?.trim().slice(0, 8) || undefined;
  if (!name) return 'Hãy đặt tên.';
  if (name.length > FEED_LIMITS.spaceName) return `Tên tối đa ${FEED_LIMITS.spaceName} ký tự.`;
  if (description && description.length > FEED_LIMITS.spaceDescription) return `Mô tả tối đa ${FEED_LIMITS.spaceDescription} ký tự.`;
  return { name, description, icon };
}

export async function createGroup(me: Me, input: SpaceInput): Promise<{ ok: true; slug: string } | Fail> {
  const data = clean(input);
  if (typeof data === 'string') return { ok: false, error: data };
  if ((await db.feedSpace.count({ where: { kind: 'GROUP', ownerId: me.id, archived: false } })) >= FEED_LIMITS.groupsOwned) {
    return { ok: false, error: `Mỗi người tạo được tối đa ${FEED_LIMITS.groupsOwned} nhóm.` };
  }
  const space = await withFreshSlug(data.name, slug => db.feedSpace.create({
    data: {
      ...data, slug, kind: 'GROUP', ownerId: me.id, inviteCode: newInviteCode(),
      members: { create: { userId: me.id, role: 'OWNER' } },
    },
    select: { slug: true },
  }));
  return { ok: true, slug: space.slug };
}

export async function createChannel(me: Me, input: SpaceInput): Promise<{ ok: true; slug: string } | Fail> {
  const data = clean(input);
  if (typeof data === 'string') return { ok: false, error: data };
  if (me.role !== 'ADMIN') {
    const mine = await db.feedSpace.count({ where: { kind: 'CHANNEL', ownerId: me.id, archived: false } });
    if (mine >= FEED_LIMITS.channelsPerMember) return { ok: false, error: `Mỗi thành viên tạo tối đa ${FEED_LIMITS.channelsPerMember} kênh.` };
  }
  const last = await db.feedSpace.aggregate({ where: { kind: 'CHANNEL' }, _max: { order: true } });
  const space = await withFreshSlug(data.name, slug => db.feedSpace.create({
    // Its maker follows it from the start.
    data: { ...data, slug, kind: 'CHANNEL', ownerId: me.id, order: (last._max.order ?? 0) + 1, members: { create: { userId: me.id, role: 'OWNER' } } },
    select: { slug: true },
  }));
  return { ok: true, slug: space.slug };
}

/**
 * Makes a space with a slug free for its name. Two spaces of the same name made at once can both pick one slug; the
 * second then meets the unique index (P2002) and tries again with the next free one.
 */
async function withFreshSlug<T>(name: string, make: (slug: string) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await make(await uniqueSpaceSlug(name));
    } catch (err) {
      const slugTaken = err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002'
        && JSON.stringify(err.meta?.target ?? '').includes('slug');
      if (!slugTaken || attempt >= 3) throw err;
    }
  }
}

/** The space, if this person runs it: an admin runs every channel and group, its maker their channel or group. */
async function managed(me: Me, spaceId: string) {
  const s = await db.feedSpace.findUnique({ where: { id: spaceId }, select: { id: true, kind: true, ownerId: true, slug: true } });
  if (!s) return null;
  return me.role === 'ADMIN' || s.ownerId === me.id ? s : null;
}

export async function updateSpace(me: Me, spaceId: string, input: SpaceInput): Promise<{ ok: true } | Fail> {
  if (!(await managed(me, spaceId))) return { ok: false, error: 'Bạn không quản lý nơi này.' };
  const data = clean(input);
  if (typeof data === 'string') return { ok: false, error: data };
  await db.feedSpace.update({ where: { id: spaceId }, data: { name: data.name, description: data.description ?? null, icon: data.icon ?? null } });
  return { ok: true };
}

/** Sets or clears a space's cover picture: only an image already stored on Lenote. */
export async function setSpaceCover(me: Me, spaceId: string, url: string | null): Promise<{ ok: true } | Fail> {
  if (!(await managed(me, spaceId))) return { ok: false, error: 'Bạn không quản lý nơi này.' };
  if (url !== null && !isStoredImageUrl(url)) return { ok: false, error: 'Ảnh không hợp lệ: chỉ dùng ảnh đã tải lên Lenote.' };
  await db.feedSpace.update({ where: { id: spaceId }, data: { coverImage: url } });
  return { ok: true };
}

/** Archives a space: it leaves the feed, its posts stay in the database. */
export async function archiveSpace(me: Me, spaceId: string, archived = true): Promise<{ ok: true } | Fail> {
  if (!(await managed(me, spaceId))) return { ok: false, error: 'Bạn không quản lý nơi này.' };
  await db.feedSpace.update({ where: { id: spaceId }, data: { archived } });
  return { ok: true };
}

export async function joinByCode(me: Me, code: string): Promise<{ ok: true; slug: string } | Fail> {
  const s = await db.feedSpace.findUnique({ where: { inviteCode: code }, select: { id: true, slug: true, kind: true, archived: true } });
  if (!s || s.kind !== 'GROUP' || s.archived) return { ok: false, error: 'Link mời không còn dùng được. Hỏi chủ nhóm link mới nhé.' };
  const key = { spaceId_userId: { spaceId: s.id, userId: me.id } };
  if (await db.feedMember.findUnique({ where: key, select: { userId: true } })) return { ok: true, slug: s.slug };
  await db.feedMember.upsert({ where: key, create: { spaceId: s.id, userId: me.id }, update: {} });
  // The group sees who came in: one line on its feed ("👋 X đã tham gia nhóm"). Leaving and coming back within a day
  // says it once.
  const recent = await db.feedPost.findFirst({
    where: { spaceId: s.id, authorId: me.id, event: 'JOINED', createdAt: { gte: new Date(Date.now() - 86400_000) } }, select: { id: true },
  });
  if (!recent) await db.feedPost.create({ data: { spaceId: s.id, authorId: me.id, content: '', event: 'JOINED' } });
  return { ok: true, slug: s.slug };
}

export async function leaveGroup(me: Me, spaceId: string): Promise<{ ok: true } | Fail> {
  const m = await db.feedMember.findUnique({ where: { spaceId_userId: { spaceId, userId: me.id } }, select: { role: true } });
  if (!m) return { ok: false, error: 'Bạn không ở trong nhóm này.' };
  if (m.role === 'OWNER') return { ok: false, error: 'Chủ nhóm không rời nhóm được. Lưu trữ nhóm nếu không dùng nữa.' };
  await db.feedMember.delete({ where: { spaceId_userId: { spaceId, userId: me.id } } });
  return { ok: true };
}

export async function removeMember(me: Me, spaceId: string, userId: string): Promise<{ ok: true } | Fail> {
  if (!(await managed(me, spaceId))) return { ok: false, error: 'Bạn không quản lý nhóm này.' };
  const m = await db.feedMember.findUnique({ where: { spaceId_userId: { spaceId, userId } }, select: { role: true } });
  if (!m) return { ok: false, error: 'Người này không ở trong nhóm.' };
  if (m.role === 'OWNER') return { ok: false, error: 'Không xoá được chủ nhóm.' };
  await db.feedMember.delete({ where: { spaceId_userId: { spaceId, userId } } });
  return { ok: true };
}

export async function resetInvite(me: Me, spaceId: string): Promise<{ ok: true; code: string } | Fail> {
  const s = await managed(me, spaceId);
  if (!s || s.kind !== 'GROUP') return { ok: false, error: 'Bạn không quản lý nhóm này.' };
  const code = newInviteCode();
  await db.feedSpace.update({ where: { id: spaceId }, data: { inviteCode: code } });
  return { ok: true, code };
}

export async function listMembers(me: Me, spaceId: string) {
  const isMember = me.role === 'ADMIN' || !!(await db.feedMember.findUnique({ where: { spaceId_userId: { spaceId, userId: me.id } }, select: { role: true } }));
  if (!isMember) return [];
  return db.feedMember.findMany({
    where: { spaceId }, orderBy: [{ role: 'asc' }, { joinedAt: 'asc' }],
    select: { role: true, joinedAt: true, user: { select: { id: true, name: true, username: true, image: true } } },
  });
}

/** A group's name and size for its invite page, without letting anyone read it. */
export async function inviteInfo(code: string) {
  return db.feedSpace.findFirst({
    where: { inviteCode: code, kind: 'GROUP', archived: false },
    select: { id: true, slug: true, name: true, description: true, icon: true, _count: { select: { members: true } }, owner: { select: { name: true } } },
  });
}

/**
 * Follows (or, with on = false, stops following) a channel: the sidebar shows only the channels one follows. A follow is
 * a FeedMember row, as a group's membership is; a channel stays open to everyone whether one follows it or not.
 */
export async function followChannel(me: Me, spaceId: string, on: boolean): Promise<{ ok: true } | Fail> {
  const s = await db.feedSpace.findUnique({ where: { id: spaceId }, select: { kind: true, archived: true } });
  if (!s || s.kind !== 'CHANNEL' || s.archived) return { ok: false, error: 'Không có kênh này.' };
  if (on) {
    await db.feedMember.upsert({ where: { spaceId_userId: { spaceId, userId: me.id } }, create: { spaceId, userId: me.id }, update: {} });
    return { ok: true };
  }
  // Its maker follows it for good, as a group's owner can't leave it (leaveGroup): they archive it instead.
  const removed = await db.feedMember.deleteMany({ where: { spaceId, userId: me.id, role: 'MEMBER' } });
  if (removed.count === 0 && await db.feedMember.findFirst({ where: { spaceId, userId: me.id, role: 'OWNER' }, select: { userId: true } })) {
    return { ok: false, error: 'Bạn tạo kênh này nên luôn theo dõi nó. Lưu trữ kênh nếu không dùng nữa.' };
  }
  return { ok: true };
}
