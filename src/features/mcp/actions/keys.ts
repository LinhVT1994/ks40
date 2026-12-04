'use server';

import { revalidatePath } from 'next/cache';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { KEYS_PER_USER, generateApiKey, parseKeyName } from '../lib/keys';

type Result<T = object> = ({ success: true } & T) | { success: false; error: string };

export type ApiKeyRow = {
  id: string; name: string; prefix: string; canWrite: boolean; createdAt: string; lastUsedAt: string | null;
  /** Set for apps connected through OAuth. */
  app: boolean;
};

async function me() {
  const session = await auth();
  if (!session?.user?.id) return null;
  return db.user.findUnique({ where: { id: session.user.id }, select: { id: true, role: true, canWrite: true, status: true } });
}

/** The current user's keys and connected apps (expired OAuth sessions that can't refresh are left out). */
export async function getApiKeysAction(): Promise<{ keys: ApiKeyRow[]; isWriter: boolean } | null> {
  const user = await me();
  if (!user) return null;
  const now = new Date();
  const rows = await db.apiKey.findMany({
    where: { userId: user.id, OR: [{ clientId: null }, { refreshExpiresAt: { gt: now } }] },
    orderBy: { createdAt: 'desc' },
    select: { id: true, name: true, prefix: true, canWrite: true, createdAt: true, lastUsedAt: true, clientId: true },
  });
  return {
    isWriter: user.role === 'ADMIN' || user.canWrite,
    keys: rows.map(r => ({ id: r.id, name: r.name, prefix: r.prefix, canWrite: r.canWrite, app: !!r.clientId, createdAt: r.createdAt.toISOString(), lastUsedAt: r.lastUsedAt?.toISOString() ?? null })),
  };
}

/** Make a key; the full key is returned once and never again. */
export async function createApiKeyAction(input: { name: string; canWrite: boolean }): Promise<Result<{ key: string }>> {
  const user = await me();
  if (!user || user.status !== 'ACTIVE') return { success: false, error: 'Bạn cần đăng nhập' };
  const name = parseKeyName(input.name);
  if (!name) return { success: false, error: 'Tên khóa cần 1–60 ký tự' };
  const isWriter = user.role === 'ADMIN' || user.canWrite;
  if (input.canWrite && !isWriter) return { success: false, error: 'Tài khoản chưa được cấp quyền viết bài' };
  const count = await db.apiKey.count({ where: { userId: user.id, clientId: null } });
  if (count >= KEYS_PER_USER) return { success: false, error: `Tối đa ${KEYS_PER_USER} khóa. Hãy xóa bớt khóa cũ.` };
  const k = generateApiKey();
  await db.apiKey.create({ data: { userId: user.id, name, prefix: k.prefix, hash: k.hash, canWrite: !!input.canWrite } });
  revalidatePath('/settings');
  return { success: true, key: k.key };
}

/** Revoke a key, or disconnect an app (it must sign in again). */
export async function revokeApiKeyAction(id: string): Promise<Result> {
  const user = await me();
  if (!user) return { success: false, error: 'Bạn cần đăng nhập' };
  const { count } = await db.apiKey.deleteMany({ where: { id, userId: user.id } });
  if (count === 0) return { success: false, error: 'Không tìm thấy khóa' };
  revalidatePath('/settings');
  return { success: true };
}
