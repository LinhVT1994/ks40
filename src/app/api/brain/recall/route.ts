import { parseRecallQuery } from '@/features/brain/lib/input';
import { brainRoute } from '@/features/brain/server/route';
import { badRequest, preflight, reply } from '@/features/brain/server/http';
import { recallMemories } from '@/features/brain/server/store';

/**
 * Ask the Brain: ?q=<question>&project=<id>&limit=. The memories whose words match, plus the ones linked to them
 * (the reasons behind a decision, what replaced it), best first, each with the `path` that brought it in.
 * With project: that project's memories and the shared ones.
 */
export const GET = brainRoute<object>(async (req, viewer) => {
  const r = parseRecallQuery(req.nextUrl.searchParams);
  if (!r.ok) return badRequest(r.error);
  return reply({ results: await recallMemories(viewer.id, r.value.q, { project: r.value.project, limit: r.value.limit }) });
});

export const OPTIONS = preflight;
