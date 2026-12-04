'use server';

import { auth } from '@/auth';
import { getAuthors } from '@/features/member/server/authors';
import { getShopProductsAction } from '@/features/shop/actions/products';
import { formatVnd } from '@/features/consultations/lib/payment';

export type QuickAuthor = { id: string; name: string; username: string | null; image: string | null; articles: number };
export type QuickProduct = { id: string; slug: string; title: string; coverImage: string | null; category: string; price: string };

/** Authors and products matching a quick search in the top bar (articles come from getArticlesAction). */
export async function quickSearchAction(q: string): Promise<{ authors: QuickAuthor[]; products: QuickProduct[] }> {
  const query = typeof q === 'string' ? q.trim().slice(0, 80) : '';
  if (query.length < 2) return { authors: [], products: [] };
  const session = await auth();
  const [{ authors }, products] = await Promise.all([
    getAuthors({ q: query, viewerId: session?.user?.id }),
    getShopProductsAction({ q: query }),
  ]);
  return {
    authors: authors.slice(0, 3).map(a => ({ id: a.id, name: a.name, username: a.username, image: a.image, articles: a.articles })),
    products: products.slice(0, 3).map(p => ({ id: p.id, slug: p.slug, title: p.title, coverImage: p.coverImage, category: p.categoryLabel, price: p.price > 0 ? formatVnd(p.price) : 'Miễn phí' })),
  };
}
