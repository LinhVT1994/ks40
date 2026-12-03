'use server';

import { db } from '@/lib/db';
import { requireAdmin } from '@/lib/authorization';
import { revalidatePath } from 'next/cache';

export type SiteAnnouncement = {
  active: boolean;
  type: 'info' | 'warning' | 'maintenance' | 'success';
  message: string;
  expiresAt?: string; // ISO string
};

export async function getAnnouncementAction(): Promise<SiteAnnouncement | null> {
  try {
    const config = await db.siteConfig.findUnique({
      where: { key: 'site_announcement' },
    });
    const data = config?.value as SiteAnnouncement | null;
    if (!data?.active) return null;
    if (data.expiresAt && new Date(data.expiresAt) < new Date()) return null;
    return data;
  } catch (error) {
    // If table does not exist due to pending migrations, return null safely
    return null; 
  }
}

export async function getSiteConfigAction(key: string) {
  await requireAdmin();
  try {
    const config = await db.siteConfig.findUnique({
      where: { key },
    });
    return config?.value ?? null;
  } catch (error) {
    return null;
  }
}

export async function setSiteConfigAction(key: string, value: unknown) {
  await requireAdmin();
  if (!['site_announcement', 'article_badges', 'site_features'].includes(key)) throw new Error('Invalid configuration key');
  await db.siteConfig.upsert({
    where: { key },
    update: { value: value as any },
    create: { key, value: value as any },
  });
  // Feature switches change the menu and which pages exist: refresh every cached page.
  if (key === 'site_features') revalidatePath('/', 'layout');
}
