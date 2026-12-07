import 'server-only';

import { NotificationType, type FeedTaskStatus } from '@prisma/client';
import { db } from '@/lib/db';
import { createNotificationAction } from '@/lib/notifications';
import { readableSpaces, type FeedUser } from './community';

/*
 * A group's workspace, beside its posts: plans and their tasks (Kế hoạch), notes (Ghi chú) and files (Tệp,
 * server/files.ts). Public channels have none: they are for posts only. A member's AI reads the workspace over MCP,
 * and can draft plans, tick tasks and write notes for them.
 *
 * Who may do what (only the group's members see any of it):
 *  - plans, tasks, notes: every member;
 *  - files: every member uploads; the uploader, the group's owner or an admin deletes.
 * Tasks are given to the group's members.
 */

type Fail = { ok: false; error: string };
type Me = { id: string; role?: string | null };
type Ai = { viaAi?: boolean; aiClient?: string | null };

export const WS_LIMITS = {
  title: 160,
  note: 4000,
  doc: 20_000,
  plans: 100,
  tasks: 500,
  docs: 100,
  tasksPerPlan: 50,
} as const;

const isAdmin = (u: FeedUser) => u?.role === 'ADMIN';
const aiFields = (ai: Ai) => ({ viaAi: !!ai.viaAi, aiClient: ai.viaAi ? ai.aiClient?.slice(0, 40) || 'AI' : null });

/**
 * The group by id or slug, if this person is in it (an admin reads every group), with what they may change:
 * canEdit (plans, tasks, notes: any member) and canManage (its owner or an admin: deletes anyone's file). Channels: null.
 */
export async function workspaceSpace(ref: string, user: FeedUser) {
  const s = await db.feedSpace.findFirst({
    // AND, not a spread: readableSpaces has an OR of its own, which would replace this one.
    where: { AND: [{ OR: [{ id: ref }, { slug: ref }] }, { kind: 'GROUP' }, isAdmin(user) ? { archived: false } : readableSpaces(user)] },
    select: { id: true, slug: true, name: true, kind: true, ownerId: true },
  });
  if (!s || !user) return null;
  const member = !!(await db.feedMember.findUnique({ where: { spaceId_userId: { spaceId: s.id, userId: user.id } }, select: { userId: true } }));
  return { ...s, canEdit: member || isAdmin(user), canManage: s.ownerId === user.id || isAdmin(user) };
}

/** Who tasks can be given to: the group's members. */
export async function assignableUsers(space: { id: string }) {
  return (await db.feedMember.findMany({ where: { spaceId: space.id }, orderBy: { joinedAt: 'asc' }, take: 200, select: { user: { select: PERSON } } })).map(m => m.user);
}

const PERSON = { id: true, name: true, username: true, image: true } as const;
export type WsPerson = { id: string; name: string | null; username: string | null; image: string | null };

const TASK_SELECT = {
  id: true, planId: true, title: true, note: true, status: true, dueAt: true, order: true, viaAi: true, aiClient: true, doneAt: true, createdAt: true,
  assignee: { select: PERSON },
} as const;

export type WsTask = {
  id: string; planId: string | null; title: string; note: string | null; status: FeedTaskStatus; dueAt: string | null;
  viaAi: boolean; aiClient: string | null; assignee: WsPerson | null;
};
export type WsPlan = {
  id: string; title: string; description: string | null; dueAt: string | null; status: 'ACTIVE' | 'DONE';
  viaAi: boolean; aiClient: string | null; createdBy: WsPerson | null; tasks: WsTask[];
};
export type WsDoc = {
  id: string; title: string; content: string; pinned: boolean; viaAi: boolean; aiClient: string | null;
  updatedAt: string; updatedBy: WsPerson | null;
};

type TaskRow = { id: string; planId: string | null; title: string; note: string | null; status: FeedTaskStatus; dueAt: Date | null; viaAi: boolean; aiClient: string | null; assignee: WsPerson | null };
const taskView = (t: TaskRow): WsTask => ({
  id: t.id, planId: t.planId, title: t.title, note: t.note, status: t.status, dueAt: t.dueAt?.toISOString() ?? null,
  viaAi: t.viaAi, aiClient: t.aiClient, assignee: t.assignee,
});

/** Everything in a workspace: plans (active first) with their tasks, tasks outside any plan, and the notes. */
export async function getWorkspace(spaceId: string) {
  const [plans, loose, docs] = await Promise.all([
    db.feedPlan.findMany({
      where: { spaceId }, orderBy: [{ status: 'asc' }, { createdAt: 'desc' }], take: WS_LIMITS.plans,
      select: {
        id: true, title: true, description: true, dueAt: true, status: true, viaAi: true, aiClient: true, createdBy: { select: PERSON },
        tasks: { orderBy: [{ order: 'asc' }, { createdAt: 'asc' }], select: TASK_SELECT },
      },
    }),
    db.feedTask.findMany({ where: { spaceId, planId: null }, orderBy: [{ order: 'asc' }, { createdAt: 'asc' }], take: WS_LIMITS.tasks, select: TASK_SELECT }),
    db.feedDoc.findMany({
      where: { spaceId }, orderBy: [{ pinned: 'desc' }, { updatedAt: 'desc' }], take: WS_LIMITS.docs,
      select: { id: true, title: true, content: true, pinned: true, viaAi: true, aiClient: true, updatedAt: true, updatedBy: { select: PERSON } },
    }),
  ]);
  return {
    plans: plans.map((p): WsPlan => ({
      id: p.id, title: p.title, description: p.description, dueAt: p.dueAt?.toISOString() ?? null, status: p.status,
      viaAi: p.viaAi, aiClient: p.aiClient, createdBy: p.createdBy, tasks: p.tasks.map(taskView),
    })),
    tasks: loose.map(taskView),
    docs: docs.map((d): WsDoc => ({ ...d, updatedAt: d.updatedAt.toISOString() })),
  };
}

/** How many tasks are still open in a space (the "Kế hoạch" tab's count). */
export const openTaskCount = (spaceId: string) => db.feedTask.count({ where: { spaceId, status: { not: 'DONE' } } });

// ─── Checks ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const NO_EDIT = 'Chỉ thành viên nhóm mới sửa được phần này.';

function cleanTitle(v: unknown): string | Fail {
  const t = typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '';
  if (!t) return { ok: false, error: 'Hãy đặt tiêu đề.' };
  if (t.length > WS_LIMITS.title) return { ok: false, error: `Tiêu đề tối đa ${WS_LIMITS.title} ký tự.` };
  return t;
}

function cleanDate(v: unknown): Date | null | undefined | Fail {
  if (v === undefined) return undefined;
  if (v === null || v === '') return null;
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) return { ok: false, error: 'Ngày hạn không hợp lệ.' };
  return d;
}

const failed = (v: unknown): v is Fail => typeof v === 'object' && v !== null && (v as Fail).ok === false;

/** The assignee, if they may hold tasks here; null clears it. */
async function checkAssignee(space: { id: string }, userId: string | null | undefined): Promise<string | null | undefined | Fail> {
  if (userId === undefined) return undefined;
  if (userId === null || userId === '') return null;
  const ok = (await assignableUsers(space)).some(u => u.id === userId);
  return ok ? userId : { ok: false, error: 'Chỉ giao việc được cho thành viên của nhóm.' };
}

/** Tells someone they were given a task (not when they gave it to themselves). */
async function notifyAssigned(task: { id: string; title: string }, space: { slug: string; name: string }, to: string, by: Me) {
  if (to === by.id) return;
  const who = (await db.user.findUnique({ where: { id: by.id }, select: { name: true } }))?.name ?? 'Ai đó';
  await createNotificationAction(to, NotificationType.TASK_ASSIGNED, `${who} giao cho bạn một việc trong ${space.name}`, {
    message: task.title, link: `/community/${space.slug}?tab=plan`, email: 'replies',
  }).catch(() => {});
}

type Space = NonNullable<Awaited<ReturnType<typeof workspaceSpace>>>;

async function editable(ref: string, me: Me): Promise<Space | Fail> {
  const s = await workspaceSpace(ref, me);
  if (!s) return { ok: false, error: 'Không tìm thấy nhóm này (kế hoạch và ghi chú chỉ có trong nhóm).' };
  return s.canEdit ? s : { ok: false, error: NO_EDIT };
}

// ─── Plans ──────────────────────────────────────────────────────────────────────────────────────────────────────────

export async function createPlan(me: Me, input: { space: string; title: string; description?: string; dueAt?: string | null; tasks?: { title: string; assigneeId?: string | null; dueAt?: string | null }[] } & Ai):
  Promise<{ ok: true; id: string; space: { slug: string; name: string } } | Fail> {
  const space = await editable(input.space, me);
  if (failed(space)) return space;
  const title = cleanTitle(input.title);
  if (failed(title)) return title;
  const dueAt = cleanDate(input.dueAt);
  if (failed(dueAt)) return dueAt;
  const description = input.description?.trim().slice(0, WS_LIMITS.note) || null;
  if ((await db.feedPlan.count({ where: { spaceId: space.id } })) >= WS_LIMITS.plans) return { ok: false, error: `Mỗi nơi có tối đa ${WS_LIMITS.plans} kế hoạch.` };

  const tasks: { title: string; assigneeId: string | null; dueAt: Date | null; order: number }[] = [];
  for (const [i, t] of (input.tasks ?? []).slice(0, WS_LIMITS.tasksPerPlan).entries()) {
    const tt = cleanTitle(t.title);
    if (failed(tt)) return { ok: false, error: `Việc thứ ${i + 1}: ${tt.error}` };
    const a = await checkAssignee(space, t.assigneeId);
    if (failed(a)) return a;
    const d = cleanDate(t.dueAt);
    if (failed(d)) return d;
    tasks.push({ title: tt, assigneeId: a ?? null, dueAt: d ?? null, order: i });
  }

  const plan = await db.feedPlan.create({
    data: {
      spaceId: space.id, title, description, dueAt: dueAt ?? null, createdById: me.id, ...aiFields(input),
      tasks: { create: tasks.map(t => ({ ...t, spaceId: space.id, createdById: me.id, ...aiFields(input) })) },
    },
    select: { id: true, tasks: { select: { id: true, title: true, assigneeId: true } } },
  });
  for (const t of plan.tasks) if (t.assigneeId) void notifyAssigned(t, space, t.assigneeId, me);
  return { ok: true, id: plan.id, space: { slug: space.slug, name: space.name } };
}

export async function updatePlan(me: Me, id: string, input: { title?: string; description?: string | null; dueAt?: string | null; status?: 'ACTIVE' | 'DONE' }): Promise<{ ok: true } | Fail> {
  const plan = await db.feedPlan.findUnique({ where: { id }, select: { spaceId: true } });
  if (!plan) return { ok: false, error: 'Không tìm thấy kế hoạch.' };
  const space = await editable(plan.spaceId, me);
  if (failed(space)) return space;
  const title = input.title === undefined ? undefined : cleanTitle(input.title);
  if (failed(title)) return title;
  const dueAt = cleanDate(input.dueAt);
  if (failed(dueAt)) return dueAt;
  await db.feedPlan.update({
    where: { id },
    data: {
      ...(title !== undefined && { title }),
      ...(input.description !== undefined && { description: input.description?.trim().slice(0, WS_LIMITS.note) || null }),
      ...(dueAt !== undefined && { dueAt }),
      ...(input.status && { status: input.status }),
    },
  });
  return { ok: true };
}

/** Deletes a plan and its tasks. */
export async function deletePlan(me: Me, id: string): Promise<{ ok: true } | Fail> {
  const plan = await db.feedPlan.findUnique({ where: { id }, select: { spaceId: true } });
  if (!plan) return { ok: false, error: 'Không tìm thấy kế hoạch.' };
  const space = await editable(plan.spaceId, me);
  if (failed(space)) return space;
  await db.feedPlan.delete({ where: { id } });
  return { ok: true };
}

// ─── Tasks ──────────────────────────────────────────────────────────────────────────────────────────────────────────

export async function createTask(me: Me, input: { space: string; title: string; planId?: string | null; note?: string; assigneeId?: string | null; dueAt?: string | null } & Ai):
  Promise<{ ok: true; task: WsTask } | Fail> {
  const space = await editable(input.space, me);
  if (failed(space)) return space;
  const title = cleanTitle(input.title);
  if (failed(title)) return title;
  const assigneeId = await checkAssignee(space, input.assigneeId);
  if (failed(assigneeId)) return assigneeId;
  const dueAt = cleanDate(input.dueAt);
  if (failed(dueAt)) return dueAt;
  if (input.planId && !(await db.feedPlan.findFirst({ where: { id: input.planId, spaceId: space.id }, select: { id: true } }))) {
    return { ok: false, error: 'Kế hoạch này không thuộc nơi đó.' };
  }
  if ((await db.feedTask.count({ where: { spaceId: space.id } })) >= WS_LIMITS.tasks) return { ok: false, error: `Mỗi nơi có tối đa ${WS_LIMITS.tasks} việc.` };
  const last = await db.feedTask.aggregate({ where: { spaceId: space.id, planId: input.planId ?? null }, _max: { order: true } });
  const t = await db.feedTask.create({
    data: {
      spaceId: space.id, planId: input.planId || null, title, note: input.note?.trim().slice(0, WS_LIMITS.note) || null,
      assigneeId: assigneeId ?? null, dueAt: dueAt ?? null, order: (last._max.order ?? -1) + 1, createdById: me.id, ...aiFields(input),
    },
    select: TASK_SELECT,
  });
  if (t.assignee) void notifyAssigned(t, space, t.assignee.id, me);
  return { ok: true, task: taskView(t) };
}

/** Changes a task: its status (ticking it), title, details, who holds it, its due date. */
export async function updateTask(me: Me, id: string, input: { title?: string; note?: string | null; status?: FeedTaskStatus; assigneeId?: string | null; dueAt?: string | null }):
  Promise<{ ok: true; task: WsTask } | Fail> {
  const cur = await db.feedTask.findUnique({ where: { id }, select: { spaceId: true, assigneeId: true, status: true } });
  if (!cur) return { ok: false, error: 'Không tìm thấy việc này.' };
  const space = await editable(cur.spaceId, me);
  if (failed(space)) return space;
  const title = input.title === undefined ? undefined : cleanTitle(input.title);
  if (failed(title)) return title;
  const assigneeId = await checkAssignee(space, input.assigneeId);
  if (failed(assigneeId)) return assigneeId;
  const dueAt = cleanDate(input.dueAt);
  if (failed(dueAt)) return dueAt;
  if (input.status && !['TODO', 'DOING', 'DONE'].includes(input.status)) return { ok: false, error: 'Trạng thái không hợp lệ.' };
  const t = await db.feedTask.update({
    where: { id },
    data: {
      ...(title !== undefined && { title }),
      ...(input.note !== undefined && { note: input.note?.trim().slice(0, WS_LIMITS.note) || null }),
      ...(input.status && { status: input.status, doneAt: input.status === 'DONE' ? (cur.status === 'DONE' ? undefined : new Date()) : null }),
      ...(assigneeId !== undefined && { assigneeId }),
      ...(dueAt !== undefined && { dueAt }),
    },
    select: TASK_SELECT,
  });
  if (assigneeId && assigneeId !== cur.assigneeId) void notifyAssigned(t, space, assigneeId, me);
  return { ok: true, task: taskView(t) };
}

export async function deleteTask(me: Me, id: string): Promise<{ ok: true } | Fail> {
  const cur = await db.feedTask.findUnique({ where: { id }, select: { spaceId: true } });
  if (!cur) return { ok: false, error: 'Không tìm thấy việc này.' };
  const space = await editable(cur.spaceId, me);
  if (failed(space)) return space;
  await db.feedTask.delete({ where: { id } });
  return { ok: true };
}

// ─── Notes ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** Writes a note: a new one, or (with id) changes one. */
export async function saveDoc(me: Me, input: { space: string; id?: string; title: string; content: string; pinned?: boolean } & Ai):
  Promise<{ ok: true; doc: WsDoc } | Fail> {
  const space = await editable(input.space, me);
  if (failed(space)) return space;
  const title = cleanTitle(input.title);
  if (failed(title)) return title;
  const content = typeof input.content === 'string' ? input.content.replace(/\r\n/g, '\n') : '';
  if (content.length > WS_LIMITS.doc) return { ok: false, error: `Nội dung tối đa ${WS_LIMITS.doc.toLocaleString('vi-VN')} ký tự.` };
  const select = { id: true, title: true, content: true, pinned: true, viaAi: true, aiClient: true, updatedAt: true, updatedBy: { select: PERSON } } as const;

  let d;
  if (input.id) {
    if (!(await db.feedDoc.findFirst({ where: { id: input.id, spaceId: space.id }, select: { id: true } }))) return { ok: false, error: 'Không tìm thấy trang này.' };
    d = await db.feedDoc.update({
      where: { id: input.id },
      data: { title, content, updatedById: me.id, ...(input.pinned !== undefined && { pinned: input.pinned }), ...aiFields(input) },
      select,
    });
  } else {
    if ((await db.feedDoc.count({ where: { spaceId: space.id } })) >= WS_LIMITS.docs) return { ok: false, error: `Mỗi nơi có tối đa ${WS_LIMITS.docs} ghi chú.` };
    d = await db.feedDoc.create({
      data: { spaceId: space.id, title, content, pinned: !!input.pinned, createdById: me.id, updatedById: me.id, ...aiFields(input) },
      select,
    });
  }
  return { ok: true, doc: { ...d, updatedAt: d.updatedAt.toISOString() } };
}

export async function deleteDoc(me: Me, id: string): Promise<{ ok: true } | Fail> {
  const d = await db.feedDoc.findUnique({ where: { id }, select: { spaceId: true } });
  if (!d) return { ok: false, error: 'Không tìm thấy trang này.' };
  const space = await editable(d.spaceId, me);
  if (failed(space)) return space;
  await db.feedDoc.delete({ where: { id } });
  return { ok: true };
}

/** The space a task lives in (its id), for tools that are given only the task. */
export async function taskSpaceId(id: string): Promise<string | null> {
  return (await db.feedTask.findUnique({ where: { id }, select: { spaceId: true } }))?.spaceId ?? null;
}
