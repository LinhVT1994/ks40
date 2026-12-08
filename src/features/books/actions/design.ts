'use server';

import { auth } from '@/auth';
import { latexContext, renderLatexPicture, saveChapterDesign, saveChapterLatex } from '@/features/books/server/design';
import { allowApiRequest } from '@/lib/rate-limit';

async function requireAdmin() {
  const session = await auth();
  if ((session?.user as { role?: string })?.role !== 'ADMIN') throw new Error('Unauthorized');
  return session!.user!.id as string;
}

const LATEX_RATE = { limit: 120, windowMs: 60 * 60_000 };

/** Save a chapter's page design from the studio (see saveChapterDesign); null turns it back into a Markdown chapter. */
export async function saveChapterDesignAction(chapterId: string, raw: unknown): Promise<{ success: true; pages: number; design: unknown; warnings?: string[] } | { success: false; error: string }> {
  await requireAdmin();
  const r = await saveChapterDesign(chapterId, raw);
  return r.success ? { success: true, pages: r.design?.pages.length ?? 0, design: r.design, warnings: r.warnings } : r;
}

/** Compile one LaTeX drawing for the studio: its stored SVG, the key it was made from and its height over width. */
export async function renderLatexPictureAction(tex: string) {
  const userId = await requireAdmin();
  if (!(await allowApiRequest('latex', userId, LATEX_RATE.limit, LATEX_RATE.windowMs))) return { success: false as const, error: 'Bạn đã dịch quá nhiều lần trong một giờ. Thử lại sau.' };
  return renderLatexPicture(tex);
}

/** Compile LaTeX for the studio's preview, without saving: the pages as pictures (data URLs), or the first error. */
export async function previewLatexAction(source: string, chapterId?: string): Promise<{ success: true; pages: string[] } | { success: false; error: string; line?: number }> {
  const userId = await requireAdmin();
  if (!(await allowApiRequest('latex', userId, LATEX_RATE.limit, LATEX_RATE.windowMs))) return { success: false, error: 'Bạn đã dịch quá nhiều lần trong một giờ. Thử lại sau.' };
  const { compileLatex, LatexError } = await import('@/features/books/server/latex');
  try {
    const out = await compileLatex(source, chapterId ? await latexContext(chapterId) : undefined);
    return { success: true, pages: out.pages.map(b => `data:image/svg+xml;base64,${b.toString('base64')}`) };
  } catch (err) {
    if (err instanceof LatexError) return { success: false, error: err.message, line: err.line };
    throw err;
  }
}

/** Compile and save a chapter written in LaTeX. */
export async function saveChapterLatexAction(chapterId: string, source: string) {
  const userId = await requireAdmin();
  if (!(await allowApiRequest('latex', userId, LATEX_RATE.limit, LATEX_RATE.windowMs))) return { success: false as const, error: 'Bạn đã dịch quá nhiều lần trong một giờ. Thử lại sau.' };
  const r = await saveChapterLatex(chapterId, source);
  return r.success ? { success: true as const, pages: r.pages } : r;
}
