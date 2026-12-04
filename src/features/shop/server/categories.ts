import 'server-only';

import { cache } from 'react';
import { db } from '@/lib/db';
import { FALLBACK_CATEGORY_LABEL, type CategoryOption } from '../lib/product';

/** Every category in display order, hidden ones included. One query per request. */
export const getAllCategories = cache(() =>
  db.productCategory.findMany({ orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }] }));

/** Categories buyers can filter by and sellers can pick. */
export const getVisibleCategories = cache(async (): Promise<CategoryOption[]> =>
  (await getAllCategories()).filter(c => !c.hidden).map(({ slug, label, color }) => ({ slug, label, color })));

/** Label and color for a product's category slug; unknown slugs read as "Khác". */
export const getCategoryLookup = cache(async () => {
  const map = new Map((await getAllCategories()).map(c => [c.slug, { label: c.label, color: c.color }]));
  return (slug: string) => map.get(slug) ?? { label: FALLBACK_CATEGORY_LABEL, color: 'zinc' };
});
