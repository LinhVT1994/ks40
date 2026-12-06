'use server';

import { revalidatePath } from 'next/cache';
import { auth } from '@/auth';
import { parseLink, parseMemoryCreate, parseMemoryPatch, parseProjectPatch } from './lib/input';
import { addMemoryLinks, BrainError, deleteFile, deleteMemory, deleteMemoryLink, findSimilarMemories, markMemoryReviewed, memoryPath, overrideMemory, replaceMemory, saveMemory, updateMemory, deleteProject, deleteRecord, deleteSession, mergeProjects, removeFingerprint, updateProject } from './server/store';

/*
 * What the Brain pages change. Each action signs the user in again and touches only their own rows.
 * Paths to revalidate are the app's routes (/brain/...), also when the page is shown on brain.lenote.dev.
 */

type Result = { success: true } | { success: false; error: string };

async function run(fn: (userId: string) => Promise<unknown>, paths: string[]): Promise<Result> {
  const session = await auth();
  if (!session?.user?.id) return { success: false, error: 'Bạn cần đăng nhập lại' };
  try {
    await fn(session.user.id);
  } catch (e) {
    if (e instanceof BrainError) {
      return { success: false, error: e.status === 404 ? 'Không tìm thấy, có thể đã bị xoá' : e.message };
    }
    throw e;
  }
  for (const p of paths) revalidatePath(p);
  // The sidebar (recent projects, storage) is part of the layout.
  revalidatePath('/brain', 'layout');
  return { success: true };
}

export async function deleteProjectAction(projectId: string) {
  return run(userId => deleteProject(userId, projectId), ['/brain']);
}

export async function renameProjectAction(projectId: string, name: string, status: string) {
  const patch = parseProjectPatch({ name, status: status.trim() || null });
  if (!patch.ok) return { success: false as const, error: 'Tên dự án cần 1–120 ký tự, trạng thái tối đa 40 ký tự' };
  return run(userId => updateProject(userId, projectId, patch.value), ['/brain', `/brain/${projectId}`]);
}

export async function mergeProjectAction(intoId: string, fromId: string) {
  return run(userId => mergeProjects(userId, intoId, fromId), ['/brain', `/brain/${intoId}`]);
}

export async function removeFingerprintAction(projectId: string, value: string) {
  return run(userId => removeFingerprint(userId, projectId, value), [`/brain/${projectId}`]);
}

export async function deleteSessionAction(projectId: string, key: string) {
  return run(userId => deleteSession(userId, projectId, key), [`/brain/${projectId}`]);
}

export async function deleteRecordAction(projectId: string, recordId: string) {
  return run(userId => deleteRecord(userId, projectId, recordId), [`/brain/${projectId}`]);
}

export async function deleteFileAction(projectId: string, id: string) {
  return run(userId => deleteFile(userId, projectId, id), [`/brain/${projectId}`]);
}

/* Memories. The forms send plain objects; they are checked like the API's JSON. */

export async function saveMemoryAction(input: { title: string; content: string; kind: string; tags: string; project: string; pinned: boolean }) {
  const m = parseMemoryCreate({ ...input, tags: splitTags(input.tags), project: input.project || null, kind: input.kind || null });
  if (!m.ok) return { success: false as const, error: memoryError(m.error) };
  return run(userId => saveMemory(userId, m.value), ['/brain/memory', ...(m.value.project ? [`/brain/${m.value.project}`] : [])]);
}

export async function updateMemoryAction(id: string, input: { title?: string; content?: string; kind?: string; tags?: string; project?: string; pinned?: boolean }) {
  const p = parseMemoryPatch({
    ...input,
    ...(input.tags !== undefined ? { tags: splitTags(input.tags) } : {}),
    ...(input.project !== undefined ? { project: input.project || null } : {}),
    ...(input.kind !== undefined ? { kind: input.kind || null } : {}),
  });
  if (!p.ok) return { success: false as const, error: memoryError(p.error) };
  return run(userId => updateMemory(userId, id, p.value, { byUser: true }), ['/brain/memory', `/brain/memory/${id}`]);
}

export async function deleteMemoryAction(id: string) {
  return run(userId => deleteMemory(userId, id), ['/brain/memory']);
}

/** Link memory `id` to `other`: direction "out" is id → other, "in" is other → id. */
export async function addMemoryLinkAction(id: string, input: { other: string; relation: string; condition: string; direction: 'out' | 'in' }) {
  const l = parseLink({ [input.direction === 'in' ? 'from' : 'to']: input.other, relation: input.relation, condition: input.condition.trim() || null });
  if (!l.ok) return { success: false as const, error: l.error.includes('condition') ? 'Điều kiện chỉ dùng cho nhánh, tối đa 200 ký tự' : 'Chọn memory và kiểu liên kết' };
  return run(userId => addMemoryLinks(userId, id, [l.value]), ['/brain/memory', `/brain/memory/${id}`, `/brain/memory/${input.other}`, '/brain/map']);
}

export async function deleteMemoryLinkAction(id: string, linkId: string) {
  return run(userId => deleteMemoryLink(userId, id, linkId), ['/brain/memory', '/brain/map']);
}

/** How two memories connect (read only). */
export async function findMemoryPathAction(from: string, to: string) {
  const session = await auth();
  if (!session?.user?.id) return { success: false as const, error: 'Bạn cần đăng nhập lại' };
  try {
    return { success: true as const, path: await memoryPath(session.user.id, from, to) };
  } catch (e) {
    if (e instanceof BrainError) return { success: false as const, error: 'Không tìm thấy memory' };
    throw e;
  }
}

/** "Đã xem": the user looked a tool-written memory over. */
export async function markMemoryReviewedAction(id: string) {
  return run(userId => markMemoryReviewed(userId, id), ['/brain/memory', `/brain/memory/${id}`]);
}

/** Memories that look like the same topic as a title being typed (read only). */
export async function similarMemoriesAction(title: string, project: string, exclude?: string) {
  const session = await auth();
  if (!session?.user?.id || title.trim().length < 3) return [];
  try {
    return await findSimilarMemories(session.user.id, title.trim().slice(0, 200), project || null, exclude);
  } catch (e) {
    if (e instanceof BrainError) return [];
    throw e;
  }
}

/** Replace a memory with a newer version: see replaceMemory(). Returns the new memory's id. */
export async function replaceMemoryAction(id: string, input: { title: string; content: string; kind: string; tags: string }) {
  const m = parseMemoryCreate({ title: input.title, content: input.content, kind: input.kind || null, tags: splitTags(input.tags) });
  if (!m.ok) return { success: false as const, error: memoryError(m.error) };
  let newId = '';
  const r = await run(async userId => {
    newId = (await replaceMemory(userId, id, { title: m.value.title, content: m.value.content, kind: m.value.kind, tags: m.value.tags, source: null }, { byUser: true })).id;
  }, ['/brain/memory', `/brain/memory/${id}`, '/brain/map']);
  return r.success ? { success: true as const, id: newId } : r;
}

/** A version of a shared memory for one project: there, it is used instead of the shared one. */
export async function overrideMemoryAction(id: string, input: { project: string; title: string; content: string; kind: string; tags: string }) {
  if (!input.project) return { success: false as const, error: 'Chọn dự án' };
  const m = parseMemoryCreate({ title: input.title, content: input.content, kind: input.kind || null, tags: splitTags(input.tags) });
  if (!m.ok) return { success: false as const, error: memoryError(m.error) };
  let newId = '';
  const r = await run(async userId => {
    newId = (await overrideMemory(userId, id, { project: input.project, title: m.value.title, content: m.value.content, kind: m.value.kind, tags: m.value.tags, source: null })).memory.id;
  }, ['/brain/memory', `/brain/memory/${id}`, '/brain/map']);
  return r.success ? { success: true as const, id: newId } : r;
}

const splitTags = (s: string) => s.split(/[,\n]/).map(t => t.trim()).filter(Boolean);

/** The parser's English message, in the page's language. */
function memoryError(e: string) {
  if (e.startsWith('title')) return 'Cần tiêu đề, tối đa 200 ký tự';
  if (e.startsWith('content')) return 'Cần nội dung, tối đa 8000 ký tự';
  if (e.includes('tag')) return 'Tối đa 10 thẻ, mỗi thẻ tối đa 40 ký tự';
  if (e.startsWith('kind')) return 'Loại tối đa 40 ký tự';
  return 'Dữ liệu chưa hợp lệ';
}
