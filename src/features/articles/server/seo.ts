import 'server-only';

import { cache } from 'react';
import { db } from '@/lib/db';

/** An article's SEO overrides, read once per request for both its metadata and its JSON-LD. */
export const getArticleSeo = cache(async (slug: string) =>
  db.article.findUnique({ where: { slug }, select: { seoTitle: true, seoDescription: true, canonicalUrl: true, ogImage: true } }));
