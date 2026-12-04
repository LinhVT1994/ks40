'use server';

import { auth } from '@/auth';
import { db } from '@/lib/db';
import { revalidatePath } from 'next/cache';

/* Series a writer owns: listed and created from the write page. Admin-curated series stay in the Studio. */

export type MySeries = { id: string; title: string; slug: string; articleCount: number };
type Result = { success: true; series: MySeries } | { success: false; error: string };

const TITLE_MAX = 120;

async function requireWriter() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) throw new Error('Unauthorized');
  const user = await db.user.findUnique({ where: { id: userId }, select: { id: true, role: true, canWrite: true, username: true } });
  if (!user || (user.role !== 'ADMIN' && !user.canWrite)) throw new Error('Bạn chưa được cấp quyền viết bài.');
  return user;
}

function toSlug(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s-]/g, '').trim().replace(/[\s-]+/g, '-').slice(0, 80).replace(/-+$/, '') || 'series';
}

export async function getMySeriesAction(): Promise<MySeries[]> {
  const user = await requireWriter();
  const rows = await db.series.findMany({
    where: { authorId: user.id },
    orderBy: { updatedAt: 'desc' },
    select: { id: true, title: true, slug: true, _count: { select: { articles: true } } },
  });
  return rows.map(r => ({ id: r.id, title: r.title, slug: r.slug, articleCount: r._count.articles }));
}

export async function createMySeriesAction(input: { title: string; description?: string }): Promise<Result> {
  const user = await requireWriter();
  const title = input.title.trim().replace(/\s+/g, ' ');
  if (title.length < 3) return { success: false, error: 'Tên series cần ít nhất 3 ký tự.' };
  if (title.length > TITLE_MAX) return { success: false, error: `Tên series tối đa ${TITLE_MAX} ký tự.` };

  const duplicate = await db.series.findFirst({ where: { authorId: user.id, title: { equals: title, mode: 'insensitive' } }, select: { id: true } });
  if (duplicate) return { success: false, error: 'Bạn đã có series cùng tên.' };

  // Slugs are global: add a short suffix when the plain one is taken.
  const base = toSlug(title);
  let slug = base;
  for (let i = 0; i < 5 && await db.series.findUnique({ where: { slug }, select: { id: true } }); i++) {
    slug = `${base}-${Math.random().toString(36).slice(2, 6)}`;
  }

  const series = await db.series.create({
    data: { title, slug, description: input.description?.trim() || null, authorId: user.id, audience: 'PUBLIC' },
    select: { id: true, title: true, slug: true },
  });
  revalidatePath(`/@${user.username || user.id}`);
  return { success: true, series: { ...series, articleCount: 0 } };
}
