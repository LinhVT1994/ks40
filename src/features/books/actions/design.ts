'use server';

import { auth } from '@/auth';
import { saveChapterDesign } from '@/features/books/server/design';

async function requireAdmin() {
  const session = await auth();
  if ((session?.user as { role?: string })?.role !== 'ADMIN') throw new Error('Unauthorized');
}

/** Save a chapter's page design from the studio (see saveChapterDesign); null turns it back into a Markdown chapter. */
export async function saveChapterDesignAction(chapterId: string, raw: unknown): Promise<{ success: true; pages: number } | { success: false; error: string }> {
  await requireAdmin();
  const r = await saveChapterDesign(chapterId, raw);
  return r.success ? { success: true, pages: r.design?.pages.length ?? 0 } : r;
}
