'use server';

import { ArticleStatus } from '@prisma/client';
import { db } from '@/lib/db';

/** Counts a copy of a published prompt (readers need not be signed in). Never throws: counting is best effort. */
export async function countPromptCopyAction(promptId: string): Promise<void> {
  if (typeof promptId !== 'string' || promptId.length > 40) return;
  await db.prompt.updateMany({ where: { id: promptId, status: ArticleStatus.PUBLISHED }, data: { copyCount: { increment: 1 } } }).catch(() => {});
}
