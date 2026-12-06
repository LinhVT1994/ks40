import { brainRoute } from '@/features/brain/server/route';
import { badRequest, preflight, reply } from '@/features/brain/server/http';
import { findSimilarMemories } from '@/features/brain/server/store';
import { parseScope } from '@/features/brain/lib/input';

/**
 * Before writing a memory: is there one on the same topic already? ?title=<planned title>&project=<id> (that
 * project's and shared ones; no project: shared ones). Up to 3, most alike first, with a 0..1 score. Replaced
 * memories are left out. Update the match (same key, or PATCH, or POST …/replace) rather than adding a copy.
 */
export const GET = brainRoute<object>(async (req, viewer) => {
  const sp = req.nextUrl.searchParams;
  const title = sp.get('title')?.trim() ?? '';
  if (!title || title.length > 200) return badRequest('title is required, at most 200 characters');
  const scope = sp.get('project') ? parseScope(sp.get('project')) : null;
  if (scope && !scope.ok) return badRequest(scope.error);
  return reply({ similar: await findSimilarMemories(viewer.id, title, scope?.value ?? null) });
});

export const OPTIONS = preflight;
