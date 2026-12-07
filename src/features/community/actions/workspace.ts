'use server';

import type { FeedTaskStatus } from '@prisma/client';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import * as ws from '../server/workspace';
import { deleteFile } from '../server/files';

/*
 * The workspace's server actions (Kế hoạch, Ghi chú, Tệp; groups only) for the web pages. Like the feed's, each reads the
 * member from the database, then hands over to server/workspace.ts, which also serves the MCP tools.
 */

async function me() {
  const id = (await auth())?.user?.id;
  if (!id) return null;
  const u = await db.user.findUnique({ where: { id }, select: { id: true, role: true, status: true } });
  return u && u.status === 'ACTIVE' ? { id: u.id, role: u.role } : null;
}

const SIGN_IN = { ok: false as const, error: 'Vui lòng đăng nhập.' };

export async function createPlanAction(input: { space: string; title: string; description?: string; dueAt?: string | null }) {
  const u = await me();
  return u ? ws.createPlan(u, input) : SIGN_IN;
}

export async function updatePlanAction(id: string, input: { title?: string; description?: string | null; dueAt?: string | null; status?: 'ACTIVE' | 'DONE' }) {
  const u = await me();
  return u ? ws.updatePlan(u, id, input) : SIGN_IN;
}

export async function deletePlanAction(id: string) {
  const u = await me();
  return u ? ws.deletePlan(u, id) : SIGN_IN;
}

export async function createTaskAction(input: { space: string; title: string; planId?: string | null; assigneeId?: string | null; dueAt?: string | null }) {
  const u = await me();
  return u ? ws.createTask(u, input) : SIGN_IN;
}

export async function updateTaskAction(id: string, input: { title?: string; note?: string | null; status?: FeedTaskStatus; assigneeId?: string | null; dueAt?: string | null }) {
  const u = await me();
  return u ? ws.updateTask(u, id, input) : SIGN_IN;
}

export async function deleteTaskAction(id: string) {
  const u = await me();
  return u ? ws.deleteTask(u, id) : SIGN_IN;
}

export async function saveDocAction(input: { space: string; id?: string; title: string; content: string; pinned?: boolean }) {
  const u = await me();
  return u ? ws.saveDoc(u, input) : SIGN_IN;
}

export async function deleteDocAction(id: string) {
  const u = await me();
  return u ? ws.deleteDoc(u, id) : SIGN_IN;
}

/** The workspace again, after a change elsewhere (another tab, an AI over MCP). */
export async function loadWorkspaceAction(space: string) {
  const u = await me();
  const s = await ws.workspaceSpace(space, u);
  return s ? ws.getWorkspace(s.id) : null;
}

/** Deletes a file of the group: its uploader, or the group's owner (or an admin). */
export async function deleteFileAction(id: string) {
  const u = await me();
  return u ? deleteFile(u, id) : SIGN_IN;
}
