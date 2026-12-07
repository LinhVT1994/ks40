import { ArticleStatus } from '@prisma/client';
import { db } from '@/lib/db';
import { promptsByAuthor, type PromptSummary } from '@/features/tools/prompts/server/queries';
import { getMyPromptsAction, type PromptRow } from '@/features/tools/prompts/actions/manage';

/*
 * What a member has contributed beyond articles: prompts to the prompt library and glossary terms.
 * The profile's "Đóng góp" tab shows the published ones to visitors, and everything with its review status to the owner.
 */

export type ContributedTerm = {
  id: string; slug: string; term: string; shortDef: string; status: ArticleStatus;
  topic: { id: string; label: string; color: string | null } | null;
  _count: { likes: number };
};

const termSelect = {
  id: true, slug: true, term: true, shortDef: true, status: true,
  topic: { select: { id: true, label: true, color: true } },
  _count: { select: { likes: true } },
} as const;

/** A member's published prompts and glossary terms, for visitors of their profile. */
export async function getPublicContributions(userId: string): Promise<{ prompts: PromptSummary[]; terms: ContributedTerm[] }> {
  const [prompts, terms] = await Promise.all([
    promptsByAuthor(userId),
    db.glossaryTerm.findMany({ where: { authorId: userId, status: ArticleStatus.PUBLISHED }, select: termSelect, orderBy: { term: 'asc' } }),
  ]);
  return { prompts, terms };
}

/** The signed-in member's own prompts and glossary terms, whatever their status, for /me. */
export async function getMyContributions(userId: string): Promise<{ prompts: PromptRow[]; terms: ContributedTerm[] }> {
  const [prompts, terms] = await Promise.all([
    getMyPromptsAction(),
    db.glossaryTerm.findMany({ where: { authorId: userId }, select: termSelect, orderBy: { updatedAt: 'desc' } }),
  ]);
  return { prompts, terms };
}
