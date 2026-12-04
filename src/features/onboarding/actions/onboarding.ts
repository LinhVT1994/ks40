'use server';

import { auth } from '@/auth';
import { db } from '@/lib/db';
import { NotificationType } from '@prisma/client';
import { createNotificationAction } from '@/lib/notifications';
import { CONTRIBUTOR_LIMITS } from '../lib/contributor';
import { unstable_cache, revalidatePath, revalidateTag } from 'next/cache';

export type OccupationOption = {
  id: string;
  value: string;
  label: string;
  emoji: string | null;
  description: string | null;
  order: number;
  enabled: boolean;
};

const _getOccupationOptionsCached = unstable_cache(
  async (): Promise<OccupationOption[]> => {
    return db.occupationOption.findMany({
      where:   { enabled: true },
      orderBy: { order: 'asc' },
    });
  },
  ['occupation-options'],
  { revalidate: 3600, tags: ['occupation-options'] },
);

export async function getOccupationOptionsAction(): Promise<OccupationOption[]> {
  return _getOccupationOptionsCached();
}

async function requireUser() {
  const session = await auth();
  if (!session?.user?.id) throw new Error('Unauthorized');
  return session.user.id;
}

export async function saveOnboardingAction(data: {
  occupation: string;
  interestedTopics: string[];
}) {
  const userId = await requireUser();

  const validTopics = await db.topic.findMany({
    where: { id: { in: data.interestedTopics } },
    select: { id: true },
  });
  const validIds = validTopics.map(t => t.id);

  await db.userOnboarding.upsert({
    where:  { userId },
    update: { occupation: data.occupation, interestedTopics: validIds },
    create: { userId, occupation: data.occupation, interestedTopics: validIds },
  });

  await (db as any).topicFollow.deleteMany({ where: { userId } });
  if (validIds.length > 0) {
    await (db as any).topicFollow.createMany({
      data: validIds.map((topicId: string) => ({ userId, topicId })),
      skipDuplicates: true,
    });
  }
}

export async function completeOnboardingAction(data: {
  occupation: string;
  interestedTopics: string[];
  /** Set when they asked to write for Lenote: the fields (top-level topic ids) and what they do. */
  contributor?: { topicIds: string[]; description: string } | null;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const userId = await requireUser();

  const validTopics = await db.topic.findMany({
    where: { id: { in: data.interestedTopics } },
    select: { id: true },
  });
  const validIds = validTopics.map(t => t.id);

  // Contributor request: checked before anything is written, so a bad request saves nothing.
  let contributor: { topicIds: string[]; description: string } | null = null;
  if (data.contributor) {
    const description = data.contributor.description.trim();
    if (description.length > CONTRIBUTOR_LIMITS.maxDescription) {
      return { ok: false, error: `Mô tả công việc tối đa ${CONTRIBUTOR_LIMITS.maxDescription} ký tự.` };
    }
    const fields = await db.topic.findMany({
      where: { id: { in: data.contributor.topicIds.slice(0, CONTRIBUTOR_LIMITS.maxFields) }, parentId: null, enabled: true },
      select: { id: true },
    });
    if (fields.length === 0) return { ok: false, error: 'Chọn ít nhất một lĩnh vực bạn muốn viết.' };
    contributor = { topicIds: fields.map(f => f.id), description };
  }

  const user = await db.user.findUnique({ where: { id: userId }, select: { name: true, email: true, canWrite: true } });
  // Writers already have the right; a request from them would only bother the admins.
  if (user?.canWrite) contributor = null;

  await db.$transaction(async (tx) => {
    await tx.userOnboarding.upsert({
      where:  { userId },
      update: { occupation: data.occupation, interestedTopics: validIds, completedAt: new Date(), skippedAt: null },
      create: { userId, occupation: data.occupation, interestedTopics: validIds, completedAt: new Date() },
    });

    await (tx as any).topicFollow.deleteMany({ where: { userId } });
    if (validIds.length > 0) {
      await (tx as any).topicFollow.createMany({
        data: validIds.map((topicId: string) => ({ userId, topicId })),
        skipDuplicates: true,
      });
    }

    if (contributor) {
      await tx.contributorApplication.upsert({
        where:  { userId },
        update: { ...contributor, status: 'PENDING', reviewedAt: null },
        create: { userId, ...contributor },
      });
    }
  });

  if (contributor && user) {
    const [admins, fields] = await Promise.all([
      db.user.findMany({ where: { role: 'ADMIN' }, select: { id: true } }),
      db.topic.findMany({ where: { id: { in: contributor.topicIds } }, select: { label: true } }),
    ]);
    const who = user.name || 'Một thành viên';
    await Promise.allSettled(admins.map(a => createNotificationAction(a.id, NotificationType.SYSTEM, 'Đăng ký cộng tác viên mới', {
      message: `${who} muốn viết về ${fields.map(f => f.label).join(', ')}.`,
      link: `/admin/users?search=${encodeURIComponent(user.email)}`,
    })));
    revalidatePath('/admin/users');
  }

  revalidatePath('/');
  return { ok: true };
}

export async function getPreferencesAction() {
  const userId = await requireUser();
  return db.userOnboarding.findUnique({
    where:  { userId },
    select: { occupation: true, interestedTopics: true, codeTheme: true },
  });
}

export async function updatePreferencesAction(data: {
  occupation?: string;
  interestedTopics?: string[];
  codeTheme?: string;
}) {
  const userId = await requireUser();
  
  // Get current preferences to handle partial updates
  const current = await db.userOnboarding.findUnique({
    where: { userId },
    select: { occupation: true, interestedTopics: true, codeTheme: true }
  });

  const occupation = data.occupation ?? current?.occupation ?? '';
  const interestedTopics = data.interestedTopics ?? current?.interestedTopics ?? [];
  const codeTheme = data.codeTheme ?? current?.codeTheme ?? 'dracula';

  const validTopics = await db.topic.findMany({
    where: { id: { in: interestedTopics } },
    select: { id: true },
  });
  const validIds = validTopics.map(t => t.id);

  await db.$transaction(async (tx) => {
    await tx.userOnboarding.upsert({
      where:  { userId },
      update: { occupation, interestedTopics: validIds, codeTheme },
      create: { userId, occupation, interestedTopics: validIds, codeTheme, completedAt: new Date() },
    });

    if (data.interestedTopics) {
      await (tx as any).topicFollow.deleteMany({ where: { userId } });
      if (validIds.length > 0) {
        await (tx as any).topicFollow.createMany({
          data: validIds.map((topicId: string) => ({ userId, topicId })),
          skipDuplicates: true,
        });
      }
    }
  });

  revalidatePath('/');
}

export async function skipOnboardingAction() {
  const userId = await requireUser();
  await db.userOnboarding.upsert({
    where:  { userId },
    update: { skippedAt: new Date() },
    create: { userId, skippedAt: new Date() },
  });
}
