'use server';

import { revalidatePath } from 'next/cache';
import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { requireAdmin } from '@/lib/authorization';
import { CATEGORY_LABEL_MAX, categorySlugFrom, isCategoryColor, isCategorySlug } from '../lib/product';

type Result = { success: true } | { success: false; error: string };

export type AdminCategoryRow = { id: string; slug: string; label: string; color: string; hidden: boolean; products: number };

const refresh = () => {
  revalidatePath('/shop', 'layout');
  revalidatePath('/admin/products/categories');
};

export async function getAdminCategoriesAction(): Promise<AdminCategoryRow[]> {
  await requireAdmin();
  const [cats, counts] = await Promise.all([
    db.productCategory.findMany({ orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }] }),
    db.product.groupBy({ by: ['category'], _count: { _all: true } }),
  ]);
  const count = new Map(counts.map(c => [c.category, c._count._all]));
  return cats.map(c => ({ id: c.id, slug: c.slug, label: c.label, color: c.color, hidden: c.hidden, products: count.get(c.slug) ?? 0 }));
}

function cleanLabel(raw: unknown) {
  const label = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
  if (!label) return { error: 'Nhập tên danh mục' } as const;
  if (label.length > CATEGORY_LABEL_MAX) return { error: `Tên danh mục tối đa ${CATEGORY_LABEL_MAX} ký tự` } as const;
  return { label } as const;
}

export async function createCategoryAction(input: { label: string; slug?: string; color: string }): Promise<Result> {
  await requireAdmin();
  const l = cleanLabel(input.label);
  if ('error' in l) return { success: false, error: l.error! };
  const slug = (input.slug?.trim() || categorySlugFrom(l.label));
  if (!isCategorySlug(slug)) return { success: false, error: 'Slug chỉ gồm a-z, 0-9 và dấu "-", tối đa 40 ký tự' };
  if (!isCategoryColor(input.color)) return { success: false, error: 'Màu không hợp lệ' };
  // New categories go last, but before "Khác" when it sits at the end.
  const last = await db.productCategory.aggregate({ _max: { sortOrder: true }, where: { slug: { not: 'other' } } });
  const sortOrder = (last._max.sortOrder ?? 0) + 10;
  try {
    await db.$transaction([
      db.productCategory.create({ data: { slug, label: l.label, color: input.color, sortOrder } }),
      db.productCategory.updateMany({ where: { slug: 'other', sortOrder: { lte: sortOrder } }, data: { sortOrder: sortOrder + 10 } }),
    ]);
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return { success: false, error: `Slug "${slug}" đã có danh mục khác dùng` };
    throw e;
  }
  refresh();
  return { success: true };
}

/** Rename, recolor or hide a category. The slug stays: products refer to it. */
export async function updateCategoryAction(id: string, input: { label?: string; color?: string; hidden?: boolean }): Promise<Result> {
  await requireAdmin();
  const data: Prisma.ProductCategoryUpdateInput = {};
  if (input.label !== undefined) {
    const l = cleanLabel(input.label);
    if ('error' in l) return { success: false, error: l.error! };
    data.label = l.label;
  }
  if (input.color !== undefined) {
    if (!isCategoryColor(input.color)) return { success: false, error: 'Màu không hợp lệ' };
    data.color = input.color;
  }
  if (input.hidden !== undefined) data.hidden = input.hidden;
  const res = await db.productCategory.updateMany({ where: { id }, data });
  if (res.count === 0) return { success: false, error: 'Không tìm thấy danh mục' };
  refresh();
  return { success: true };
}

/** Swap a category with its neighbour in the display order. */
export async function moveCategoryAction(id: string, direction: 'up' | 'down'): Promise<Result> {
  await requireAdmin();
  const cats = await db.productCategory.findMany({ orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }], select: { id: true } });
  const i = cats.findIndex(c => c.id === id);
  const j = direction === 'up' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= cats.length) return { success: true };
  [cats[i], cats[j]] = [cats[j], cats[i]];
  // Rewrite the whole order so ties and gaps never matter.
  await db.$transaction(cats.map((c, k) => db.productCategory.update({ where: { id: c.id }, data: { sortOrder: (k + 1) * 10 } })));
  refresh();
  return { success: true };
}

/** Delete a category no product uses; otherwise hide it instead. */
export async function deleteCategoryAction(id: string): Promise<Result> {
  await requireAdmin();
  const c = await db.productCategory.findUnique({ where: { id }, select: { slug: true } });
  if (!c) return { success: false, error: 'Không tìm thấy danh mục' };
  const used = await db.product.count({ where: { category: c.slug } });
  if (used > 0) return { success: false, error: `Còn ${used} sản phẩm thuộc danh mục này. Hãy ẩn danh mục thay vì xóa.` };
  await db.productCategory.delete({ where: { id } });
  refresh();
  return { success: true };
}
