import 'server-only';

import { cache } from 'react';
import { db } from '@/lib/db';

/** SiteConfig key for on/off switches of whole site sections, set in Admin → Cài đặt → Tính năng. */
export const FEATURES_CONFIG_KEY = 'site_features';

export type SiteFeatures = {
  /** The whole /books section (listing, book and chapter pages) and the "Sách" menu item. */
  books: boolean;
};

export const DEFAULT_SITE_FEATURES: SiteFeatures = { books: false };

/** Current feature switches, read once per request. Falls back to defaults if the row or table is missing. */
export const getSiteFeatures = cache(async (): Promise<SiteFeatures> => {
  const row = await db.siteConfig.findUnique({ where: { key: FEATURES_CONFIG_KEY } }).catch(() => null);
  return { ...DEFAULT_SITE_FEATURES, ...((row?.value as Partial<SiteFeatures> | null) ?? {}) };
});
