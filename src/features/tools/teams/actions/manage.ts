'use server';

import { revalidatePath } from 'next/cache';
import { ArticleStatus, NotificationType, Prisma } from '@prisma/client';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { slugify } from '@/lib/slugify';
import { createNotificationAction } from '@/lib/notifications';
import { teamsEnabled } from '../lib/enabled';
import { cleanLinks, cleanPt, RESERVED_SLUGS, TEAM_LIMITS, type TeamLayout, type TeamLink } from '../lib/limits';

/*
 * Making AI teams, the way the prompt library works: any signed-in member builds a team, saves it as a draft or sends
 * it for review; an admin publishes it or turns it down with a note. An admin's own teams publish straight away.
 */

type Me = { id: string; name: string | null; isAdmin: boolean };
type Result = { success: true; id: string; slug: string } | { success: false; error: string };

/** The signed-in member, read from the database (the session's role may be stale); locked accounts can't post. */
async function requireMember(): Promise<Me> {
  if (!teamsEnabled()) throw new Error('Đội AI đang tạm ẩn.');
  const session = await auth();
  const id = session?.user?.id;
  if (!id) throw new Error('Unauthorized');
  const u = await db.user.findUnique({ where: { id }, select: { id: true, name: true, role: true, status: true } });
  if (!u || u.status !== 'ACTIVE') throw new Error('Unauthorized');
  return { id: u.id, name: u.name, isAdmin: u.role === 'ADMIN' };
}

async function requireAdmin(): Promise<Me> {
  const me = await requireMember();
  if (!me.isAdmin) throw new Error('Unauthorized');
  return me;
}

export type TeamMemberData = { name: string; role: string; prompt: string; handoff?: string; posX?: number | null; posY?: number | null };

export type TeamFormData = {
  name: string;
  description: string;
  outcome?: string;
  topicId?: string | null;
  members: TeamMemberData[];
  layout?: TeamLayout | null;
  links?: TeamLink[];
  /** A member picks DRAFT or PENDING; an admin may pick any status. */
  status: ArticleStatus;
};

const LIST_SELECT = {
  id: true, slug: true, name: true, description: true, status: true, reviewNote: true, copyCount: true, createdAt: true, updatedAt: true,
  topic: { select: { label: true, color: true } },
  members: { select: { name: true }, orderBy: { order: 'asc' } },
  author: { select: { id: true, name: true, username: true } },
} satisfies Prisma.AiTeamSelect;

export type TeamRow = Prisma.AiTeamGetPayload<{ select: typeof LIST_SELECT }>;

/** Every team, the ones waiting for review first. */
export async function getAdminTeamsAction(): Promise<TeamRow[]> {
  await requireAdmin();
  const rows = await db.aiTeam.findMany({ orderBy: { updatedAt: 'desc' }, select: LIST_SELECT });
  return [...rows.filter(r => r.status === ArticleStatus.PENDING), ...rows.filter(r => r.status !== ArticleStatus.PENDING)];
}

/** The signed-in member's own teams. */
export async function getMyTeamsAction(): Promise<TeamRow[]> {
  const me = await requireMember();
  return db.aiTeam.findMany({ where: { authorId: me.id }, orderBy: { updatedAt: 'desc' }, select: LIST_SELECT });
}

/** A team to edit: any for an admin, only their own for a member. */
export async function getTeamForEditAction(id: string) {
  const me = await requireMember();
  return db.aiTeam.findFirst({
    where: me.isAdmin ? { id } : { id, authorId: me.id },
    select: {
      id: true, slug: true, name: true, description: true, outcome: true, topicId: true, status: true, reviewNote: true, layout: true, links: true,
      members: { select: { name: true, role: true, prompt: true, handoff: true, posX: true, posY: true }, orderBy: { order: 'asc' } },
      author: { select: { id: true, name: true } },
    },
  });
}

/** The fields a team can be filed under: the enabled top-level topics. */
export async function getTeamTopicOptionsAction() {
  return db.topic.findMany({ where: { enabled: true, parentId: null }, select: { id: true, label: true }, orderBy: { order: 'asc' } });
}

async function uniqueSlug(name: string, exceptId?: string) {
  const base = (slugify(name) || 'doi-ai').slice(0, 80).replace(/-$/, '');
  for (let n = 1; ; n++) {
    const slug = n === 1 && !RESERVED_SLUGS.has(base) ? base : `${base}-${n}`;
    const taken = await db.aiTeam.findUnique({ where: { slug }, select: { id: true } });
    if (!taken || taken.id === exceptId) return slug;
  }
}

function revalidateTeams(slug?: string) {
  revalidatePath('/tools/teams');
  revalidatePath('/tools/teams/mine');
  revalidatePath('/admin/teams');
  if (slug) revalidatePath(`/tools/teams/${slug}`);
}

const L = TEAM_LIMITS;

function check(data: TeamFormData): string | null {
  const name = data.name?.trim() ?? '';
  const description = data.description?.trim() ?? '';
  if (!name) return 'Đặt tên cho đội.';
  if (name.length > L.name) return `Tên đội tối đa ${L.name} ký tự.`;
  if (!description) return 'Viết một dòng mô tả đội làm gì.';
  if (description.length > L.description) return `Mô tả tối đa ${L.description} ký tự.`;
  if ((data.outcome?.trim().length ?? 0) > L.outcome) return `Kết quả cuối tối đa ${L.outcome} ký tự.`;
  if (!Array.isArray(data.members)) return 'Danh sách thành viên không hợp lệ.';
  if (data.members.length < L.minMembers) return `Đội cần ít nhất ${L.minMembers} thành viên.`;
  if (data.members.length > L.maxMembers) return `Đội có tối đa ${L.maxMembers} thành viên.`;
  for (const [i, m] of data.members.entries()) {
    const who = `Thành viên ${i + 1}`;
    if (!m || typeof m !== 'object') return `${who} không hợp lệ.`;
    const [mName, role, prompt, handoff] = [m.name, m.role, m.prompt, m.handoff ?? ''].map(v => (typeof v === 'string' ? v.trim() : null));
    if (mName === null || role === null || prompt === null || handoff === null) return `${who} không hợp lệ.`;
    if (!mName) return `${who}: đặt tên cho bot.`;
    if (mName.length > L.memberName) return `${who}: tên tối đa ${L.memberName} ký tự.`;
    if (!role) return `${who}: viết một dòng về việc của bot.`;
    if (role.length > L.memberRole) return `${who}: vai trò tối đa ${L.memberRole} ký tự.`;
    if (prompt.length < 20) return `${who}: hướng dẫn cho bot quá ngắn.`;
    if (prompt.length > L.memberPrompt) return `${who}: hướng dẫn tối đa ${L.memberPrompt} ký tự.`;
    if (handoff.length > L.memberHandoff) return `${who}: phần bàn giao tối đa ${L.memberHandoff} ký tự.`;
  }
  const links = cleanLinks(data.links, data.members.length, true);
  if (typeof links === 'string') return links;
  if (!Object.values(ArticleStatus).includes(data.status)) return 'Trạng thái không hợp lệ.';
  return null;
}

export async function saveTeamAction(data: TeamFormData, id?: string): Promise<Result> {
  let me: Me;
  try { me = await requireMember(); } catch { return { success: false, error: 'Vui lòng đăng nhập để tạo đội.' }; }
  const invalid = check(data);
  if (invalid) return { success: false, error: invalid };

  // A member saves a draft or sends it for review; only an admin publishes or rejects.
  const status = me.isAdmin ? data.status : data.status === ArticleStatus.DRAFT ? ArticleStatus.DRAFT : ArticleStatus.PENDING;

  const old = id ? await db.aiTeam.findUnique({ where: { id }, select: { authorId: true, status: true, slug: true } }) : null;
  if (id && !old) return { success: false, error: 'Không tìm thấy đội.' };
  if (old && !me.isAdmin && old.authorId !== me.id) return { success: false, error: 'Bạn chỉ sửa được đội của mình.' };

  if (!me.isAdmin && status === ArticleStatus.PENDING && old?.status !== ArticleStatus.PENDING) {
    const waiting = await db.aiTeam.count({ where: { authorId: me.id, status: ArticleStatus.PENDING } });
    if (waiting >= L.pending) return { success: false, error: `Bạn đang có ${waiting} đội chờ duyệt. Đợi admin duyệt bớt rồi gửi tiếp nhé.` };
  }

  let topicId = data.topicId || null;
  if (topicId && !(await db.topic.findFirst({ where: { id: topicId, enabled: true }, select: { id: true } }))) topicId = null;

  const name = data.name.trim();
  const fields = {
    name,
    description: data.description.trim(),
    outcome: data.outcome?.trim() || null,
    topicId,
    status,
    layout: data.layout && (cleanPt(data.layout.start) || cleanPt(data.layout.end))
      ? { start: cleanPt(data.layout.start), end: cleanPt(data.layout.end) } : Prisma.DbNull,
    links: (() => { const l = cleanLinks(data.links, data.members.length) as TeamLink[]; return l.length ? l : Prisma.DbNull; })(),
    // Sending again, or publishing, clears an old rejection note.
    ...(status !== ArticleStatus.REJECTED ? { reviewNote: null } : {}),
  };
  // The slug stays once the team has been published, so its links keep working.
  const slug = old && old.status === ArticleStatus.PUBLISHED ? old.slug : await uniqueSlug(name, id);
  const members = data.members.map((m, order) => ({
    order, name: m.name.trim(), role: m.role.trim(), prompt: m.prompt.trim(), handoff: m.handoff?.trim() || null,
    ...(() => { const p = cleanPt({ x: m.posX, y: m.posY }); return { posX: p?.x ?? null, posY: p?.y ?? null }; })(),
  }));

  const saved = await db.$transaction(async tx => {
    const t = old && id
      ? await tx.aiTeam.update({ where: { id }, data: { ...fields, slug }, select: { id: true, slug: true, authorId: true } })
      : await tx.aiTeam.create({ data: { ...fields, slug, authorId: me.id }, select: { id: true, slug: true, authorId: true } });
    await tx.aiTeamMember.deleteMany({ where: { teamId: t.id } });
    await tx.aiTeamMember.createMany({ data: members.map(m => ({ ...m, teamId: t.id })) });
    return t;
  });

  if (status === ArticleStatus.PENDING && old?.status !== ArticleStatus.PENDING) {
    const admins = await db.user.findMany({ where: { role: 'ADMIN' }, select: { id: true } });
    await Promise.allSettled(admins.map(a => createNotificationAction(a.id, NotificationType.ARTICLE_SUBMITTED, 'Đội AI mới chờ duyệt', {
      message: `${me.name || 'Thành viên'} vừa gửi đội "${name}".`, link: `/admin/teams/${saved.id}/edit`,
    })));
  }
  if (status === ArticleStatus.PUBLISHED && old && old.status !== ArticleStatus.PUBLISHED && saved.authorId && saved.authorId !== me.id) {
    await createNotificationAction(saved.authorId, NotificationType.ARTICLE_APPROVED, `Đội "${name}" đã được duyệt!`, {
      message: 'Đội AI của bạn đã lên Lenote.', link: `/tools/teams/${saved.slug}`,
    }).catch(() => null);
  }

  revalidateTeams(old?.slug !== saved.slug ? old?.slug : undefined);
  revalidateTeams(saved.slug);
  return { success: true, id: saved.id, slug: saved.slug };
}

/** An admin turns down a member's team, saying why; the member can change it and send it again. */
export async function rejectTeamAction(id: string, note: string): Promise<Result> {
  try { await requireAdmin(); } catch { return { success: false, error: 'Bạn không có quyền.' }; }
  const reviewNote = typeof note === 'string' ? note.trim().slice(0, 500) || null : null;
  if (!reviewNote) return { success: false, error: 'Ghi lý do để người tạo biết cần sửa gì.' };
  const t = await db.aiTeam.update({ where: { id }, data: { status: ArticleStatus.REJECTED, reviewNote }, select: { id: true, slug: true, name: true, authorId: true } }).catch(() => null);
  if (!t) return { success: false, error: 'Không tìm thấy đội.' };
  if (t.authorId) {
    await createNotificationAction(t.authorId, NotificationType.ARTICLE_REJECTED, `Đội "${t.name}" chưa được duyệt`, {
      message: reviewNote, link: `/tools/teams/mine/${t.id}`,
    }).catch(() => null);
  }
  revalidateTeams(t.slug);
  return { success: true, id: t.id, slug: t.slug };
}

export async function deleteTeamAction(id: string): Promise<{ success: boolean; error?: string }> {
  let me: Me;
  try { me = await requireMember(); } catch { return { success: false, error: 'Bạn không có quyền.' }; }
  const t = await db.aiTeam.findFirst({ where: me.isAdmin ? { id } : { id, authorId: me.id }, select: { slug: true } });
  if (!t) return { success: false, error: 'Không tìm thấy đội.' };
  await db.aiTeam.delete({ where: { id } });
  revalidateTeams(t.slug);
  return { success: true };
}
