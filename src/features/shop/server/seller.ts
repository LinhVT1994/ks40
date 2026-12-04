import 'server-only';

import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db';
import { slugify } from '@/lib/slugify';
import { parseProductInput, type ProductInput } from '../lib/product';
import { getVisibleCategories } from './categories';

/* Creating a product as its seller, shared by the shop editor (saveProductAction) and the MCP connector. */

export async function uniqueProductSlug(title: string) {
  // "/shop/manage" is the seller dashboard, so that slug is taken.
  const raw = slugify(title).slice(0, 60);
  const base = !raw || raw === 'heading' ? 'san-pham' : raw === 'manage' ? 'manage-tool' : raw;
  for (let i = 0; i < 5; i++) {
    const slug = i === 0 ? base : `${base}-${Math.random().toString(36).slice(2, 6)}`;
    if (!(await db.product.findUnique({ where: { slug }, select: { id: true } }))) return slug;
  }
  return `${base}-${Date.now().toString(36)}`;
}

/** A new product, as a draft (DRAFT) nobody else sees, for a seller the caller has already checked. */
export async function createProduct(sellerId: string, input: ProductInput) {
  const parsed = parseProductInput(input);
  if (!parsed.ok) return { success: false as const, error: parsed.error };
  const data = parsed.product;
  if (!(await getVisibleCategories()).some(c => c.slug === data.category)) return { success: false as const, error: 'Danh mục không tồn tại. Hãy chọn danh mục khác.' };
  const created = await db.product.create({ data: { ...data, sellerId, slug: await uniqueProductSlug(data.title) }, select: { id: true, slug: true } });
  revalidatePath('/shop');
  revalidatePath('/shop/manage');
  return { success: true as const, ...created };
}
