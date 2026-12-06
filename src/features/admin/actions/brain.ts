'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/authorization';
import { parseMemoryPatch } from '@/features/brain/lib/input';
import { BrainError, deleteFile, deleteLogs, deleteMemory, deleteProject, deleteRecord, deleteSession, getMemory, getProject, updateMemory } from '@/features/brain/server/store';
import { brainOwner, logBrainAccess } from '../server/brain';

/*
 * What admins may change in a user's Brain (Studio → Brain). Each action checks the admin again,
 * runs the same store function the user's own page uses, with the owner's id, and writes the change
 * to the Activity log. A memory edited here does not count as looked over by its owner.
 */

type Result = { success: true } | { success: false; error: string };

async function run(
  ownerId: string,
  fn: () => Promise<{ action: string; what: string; link: string; detail?: Record<string, string> }>,
  paths: string[],
): Promise<Result> {
  let admin;
  try { admin = await requireAdmin(); } catch { return { success: false, error: 'Bạn không có quyền quản trị' }; }
  const owner = await brainOwner(ownerId);
  if (!owner) return { success: false, error: 'Không tìm thấy người dùng' };
  try {
    const done = await fn();
    await logBrainAccess({ admin: { id: admin.id!, name: admin.name }, owner, ...done });
  } catch (e) {
    if (e instanceof BrainError) return { success: false, error: e.status === 404 ? 'Không tìm thấy, có thể đã bị xoá' : e.message };
    throw e;
  }
  for (const p of paths) revalidatePath(p);
  revalidatePath('/admin/brain');
  return { success: true };
}

const userPage = (u: string) => `/admin/brain/${u}`;
const projectPage = (u: string, p: string) => `/admin/brain/${u}/${p}`;

export async function adminDeleteBrainProjectAction(userId: string, projectId: string) {
  return run(userId, async () => {
    const p = await getProject(userId, projectId);
    await deleteProject(userId, projectId);
    return { action: 'delete-project', what: `dự án “${p.name}”`, link: userPage(userId), detail: { projectId } };
  }, [userPage(userId)]);
}

export async function adminDeleteBrainSessionAction(userId: string, projectId: string, key: string) {
  return run(userId, async () => {
    const p = await getProject(userId, projectId);
    await deleteSession(userId, projectId, key);
    return { action: 'delete-session', what: `phiên “${key}” của dự án “${p.name}”`, link: projectPage(userId, projectId), detail: { projectId, session: key } };
  }, [projectPage(userId, projectId)]);
}

export async function adminDeleteBrainRecordAction(userId: string, projectId: string, recordId: string) {
  return run(userId, async () => {
    const p = await getProject(userId, projectId);
    await deleteRecord(userId, projectId, recordId);
    return { action: 'delete-record', what: `một bản ghi của dự án “${p.name}”`, link: projectPage(userId, projectId), detail: { projectId, recordId } };
  }, [projectPage(userId, projectId)]);
}

export async function adminDeleteBrainFileAction(userId: string, projectId: string, fileId: string) {
  return run(userId, async () => {
    const p = await getProject(userId, projectId);
    await deleteFile(userId, projectId, fileId);
    return { action: 'delete-file', what: `một file của dự án “${p.name}”`, link: projectPage(userId, projectId), detail: { projectId, fileId } };
  }, [projectPage(userId, projectId), userPage(userId)]);
}

export async function adminDeleteBrainLogsAction(userId: string, projectId: string) {
  return run(userId, async () => {
    const p = await getProject(userId, projectId);
    const { deleted } = await deleteLogs(userId, projectId, null);
    return { action: 'delete-logs', what: `${deleted} dòng nhật ký của dự án “${p.name}”`, link: projectPage(userId, projectId), detail: { projectId, deleted: String(deleted) } };
  }, [projectPage(userId, projectId)]);
}

export async function adminDeleteBrainMemoryAction(userId: string, memoryId: string) {
  return run(userId, async () => {
    const m = await getMemory(userId, memoryId);
    await deleteMemory(userId, memoryId);
    return { action: 'delete-memory', what: `memory “${m.title}”`, link: `${userPage(userId)}?tab=memory`, detail: { memoryId } };
  }, [userPage(userId)]);
}

export async function adminUpdateBrainMemoryAction(userId: string, memoryId: string, input: { title: string; content: string; kind: string; tags: string; pinned: boolean }) {
  const patch = parseMemoryPatch({
    title: input.title, content: input.content, kind: input.kind.trim() || null, pinned: input.pinned,
    tags: input.tags.split(/[,\n]/).map(t => t.trim()).filter(Boolean),
  });
  if (!patch.ok) return { success: false as const, error: 'Dữ liệu chưa hợp lệ: cần tiêu đề (≤ 200 ký tự), nội dung (≤ 8000 ký tự), tối đa 10 thẻ' };
  return run(userId, async () => {
    const before = await getMemory(userId, memoryId);
    await updateMemory(userId, memoryId, patch.value);
    return { action: 'edit-memory', what: `memory “${before.title}”`, link: `${userPage(userId)}?tab=memory`, detail: { memoryId } };
  }, [userPage(userId)]);
}
