import 'server-only';

import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { deletePrivateFile, getPrivateFile, newPrivateKey, putPrivateFile } from '@/lib/private-file-store';
import { FILE_LIMITS, cleanFileName, extOf, fileProblem, formatBytes, mimeOf } from '../lib/files';
import { workspaceSpace, type WsPerson } from './workspace';

/*
 * A group's files (tab Tệp): any member uploads, every member downloads, the uploader or the group's owner (or an
 * admin) deletes. Kept in private storage; /api/feed/files/<id> serves one after checking the reader is in the group.
 */

const log = logger.child({ module: 'community/files' });

type Me = { id: string; role?: string | null };
type Fail = { ok: false; error: string };

export type WsFile = { id: string; name: string; size: number; mime: string; createdAt: string; uploadedBy: WsPerson | null };

const SELECT = {
  id: true, name: true, size: true, mime: true, createdAt: true,
  uploadedBy: { select: { id: true, name: true, username: true, image: true } },
} as const;

const view = (f: { id: string; name: string; size: number; mime: string; createdAt: Date; uploadedBy: WsPerson | null }): WsFile => ({ ...f, createdAt: f.createdAt.toISOString() });

export async function listFiles(spaceId: string): Promise<WsFile[]> {
  return (await db.feedFile.findMany({ where: { spaceId }, orderBy: { createdAt: 'desc' }, take: FILE_LIMITS.perSpace, select: SELECT })).map(view);
}

export async function fileStats(spaceId: string) {
  const a = await db.feedFile.aggregate({ where: { spaceId }, _count: true, _sum: { size: true } });
  return { count: a._count, bytes: a._sum.size ?? 0 };
}

/** Stores a file in the group `ref` (id or slug) for a member of it. */
export async function addFile(me: Me, ref: string, file: { name: string; buffer: Buffer }): Promise<{ ok: true; file: WsFile } | Fail> {
  const s = await workspaceSpace(ref, me);
  if (!s?.canEdit) return { ok: false, error: 'Chỉ thành viên nhóm mới tải tệp lên được.' };
  const name = cleanFileName(file.name);
  const problem = fileProblem(name, file.buffer.length);
  if (problem) return { ok: false, error: problem };
  // A quick look first, so a full group refuses before the bytes are stored; the check that counts is the one below.
  const full = quotaProblem(await fileStats(s.id), file.buffer.length);
  if (full) return { ok: false, error: full };
  const mime = mimeOf(name);
  const key = newPrivateKey(`feed/${s.id}`, extOf(name));
  await putPrivateFile(key, file.buffer, mime);
  try {
    // One upload per group at a time (a lock held to the end of the transaction), so two at once can't both fit
    // under the limit and go over it together.
    const r = await db.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`feed-files:${s.id}`}))`;
      const a = await tx.feedFile.aggregate({ where: { spaceId: s.id }, _count: true, _sum: { size: true } });
      const problem = quotaProblem({ count: a._count, bytes: a._sum.size ?? 0 }, file.buffer.length);
      if (problem) return { ok: false as const, error: problem };
      const row = await tx.feedFile.create({ data: { spaceId: s.id, name, size: file.buffer.length, mime, storageKey: key, uploadedById: me.id }, select: SELECT });
      return { ok: true as const, file: view(row) };
    });
    if (!r.ok) await deletePrivateFile(key).catch(() => {});
    return r;
  } catch (err) {
    await deletePrivateFile(key).catch(() => {});
    throw err;
  }
}

/** Why a group holding `stats` can't take one more file of `size` bytes, or null when it can. */
function quotaProblem(stats: { count: number; bytes: number }, size: number): string | null {
  if (stats.count >= FILE_LIMITS.perSpace) return `Nhóm đã có ${FILE_LIMITS.perSpace} tệp. Xoá bớt tệp cũ trước.`;
  if (stats.bytes + size > FILE_LIMITS.spaceBytes) {
    return `Nhóm đã dùng ${formatBytes(stats.bytes)} / ${formatBytes(FILE_LIMITS.spaceBytes)}. Xoá bớt tệp cũ trước.`;
  }
  return null;
}

/** Deletes a file: its uploader, or the group's owner or an admin. */
export async function deleteFile(me: Me, id: string): Promise<{ ok: true } | Fail> {
  const f = await db.feedFile.findUnique({ where: { id }, select: { spaceId: true, uploadedById: true, storageKey: true } });
  const s = f && await workspaceSpace(f.spaceId, me);
  if (!f || !s) return { ok: false, error: 'Không tìm thấy tệp.' };
  if (f.uploadedById !== me.id && !s.canManage) return { ok: false, error: 'Chỉ người tải lên hoặc chủ nhóm mới xoá được tệp này.' };
  await db.feedFile.delete({ where: { id } });
  // The row is gone, so nobody reaches the blob any more; a blob left behind is only space.
  await deletePrivateFile(f.storageKey).catch(err => log.warn({ err, id }, 'Could not delete a group file from storage'));
  return { ok: true };
}

/** The file and its bytes, for someone in its group (or an admin); null otherwise. */
export async function openFile(me: Me | null, id: string) {
  if (!me) return null;
  const f = await db.feedFile.findUnique({ where: { id }, select: { spaceId: true, name: true, mime: true, storageKey: true } });
  if (!f || !(await workspaceSpace(f.spaceId, me))) return null;
  const data = await getPrivateFile(f.storageKey);
  return data && { ...f, ...data };
}
