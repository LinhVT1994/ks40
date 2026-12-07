'use server';

import { revalidatePath } from 'next/cache';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { slugify } from '@/lib/slugify';

/* Admins manage the kinds of work prompts are filed under (/admin/prompts/tasks). */

type Result = { success: true } | { success: false; error: string };

async function isAdmin() {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return false;
  const u = await db.user.findUnique({ where: { id }, select: { role: true, status: true } });
  return u?.role === 'ADMIN' && u.status === 'ACTIVE';
}

function revalidate() {
  revalidatePath('/tools/prompts');
  revalidatePath('/admin/prompts/tasks');
}

export async function listPromptTasksAction() {
  if (!(await isAdmin())) throw new Error('Unauthorized');
  return db.promptTask.findMany({
    select: { id: true, slug: true, label: true, order: true, _count: { select: { prompts: true } } },
    orderBy: [{ order: 'asc' }, { label: 'asc' }],
  });
}

function cleanLabel(label: unknown): string | null {
  const l = typeof label === 'string' ? label.trim().replace(/\s+/g, ' ') : '';
  return l && l.length <= 40 ? l : null;
}

async function freeSlug(label: string, exceptId?: string) {
  const base = slugify(label).slice(0, 40).replace(/-$/, '') || 'cong-viec';
  for (let n = 1; ; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    const taken = await db.promptTask.findUnique({ where: { slug }, select: { id: true } });
    if (!taken || taken.id === exceptId) return slug;
  }
}

export async function createPromptTaskAction(label: string): Promise<Result> {
  if (!(await isAdmin())) return { success: false, error: 'Bạn không có quyền.' };
  const l = cleanLabel(label);
  if (!l) return { success: false, error: 'Tên loại công việc từ 1 đến 40 ký tự.' };
  if (await db.promptTask.findFirst({ where: { label: { equals: l, mode: 'insensitive' } }, select: { id: true } })) return { success: false, error: 'Đã có loại công việc này.' };
  const last = await db.promptTask.aggregate({ _max: { order: true } });
  await db.promptTask.create({ data: { label: l, slug: await freeSlug(l), order: (last._max.order ?? 0) + 1 } });
  revalidate();
  return { success: true };
}

/** Renames a kind of work. Its slug (used in filter links) stays, so shared links keep working. */
export async function renamePromptTaskAction(id: string, label: string): Promise<Result> {
  if (!(await isAdmin())) return { success: false, error: 'Bạn không có quyền.' };
  const l = cleanLabel(label);
  if (!l) return { success: false, error: 'Tên loại công việc từ 1 đến 40 ký tự.' };
  if (await db.promptTask.findFirst({ where: { label: { equals: l, mode: 'insensitive' }, id: { not: id } }, select: { id: true } })) return { success: false, error: 'Đã có loại công việc này.' };
  const { count } = await db.promptTask.updateMany({ where: { id }, data: { label: l } });
  if (!count) return { success: false, error: 'Không tìm thấy.' };
  revalidate();
  return { success: true };
}

/** Moves a kind of work one place up or down in the list. */
export async function movePromptTaskAction(id: string, dir: -1 | 1): Promise<Result> {
  if (!(await isAdmin())) return { success: false, error: 'Bạn không có quyền.' };
  const all = await db.promptTask.findMany({ select: { id: true }, orderBy: [{ order: 'asc' }, { label: 'asc' }] });
  const i = all.findIndex(t => t.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= all.length) return { success: true };
  [all[i], all[j]] = [all[j], all[i]];
  await db.$transaction(all.map((t, order) => db.promptTask.update({ where: { id: t.id }, data: { order } })));
  revalidate();
  return { success: true };
}

/** Deletes a kind of work; its prompts stay, with no kind of work. */
export async function deletePromptTaskAction(id: string): Promise<Result> {
  if (!(await isAdmin())) return { success: false, error: 'Bạn không có quyền.' };
  const { count } = await db.promptTask.deleteMany({ where: { id } });
  if (!count) return { success: false, error: 'Không tìm thấy.' };
  revalidate();
  return { success: true };
}
