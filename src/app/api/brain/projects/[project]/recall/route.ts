import { parseRecallQuery } from '@/features/brain/lib/input';
import { brainRoute } from '@/features/brain/server/route';
import { badRequest, preflight, reply } from '@/features/brain/server/http';
import { recallMemories } from '@/features/brain/server/store';

type P = { project: string };

/** GET /recall for this project: its memories and the shared ones. ?q=<question>&limit= */
export const GET = brainRoute<P>(async (req, viewer, { project }) => {
  const sp = new URLSearchParams(req.nextUrl.searchParams);
  sp.delete('project');
  const r = parseRecallQuery(sp);
  if (!r.ok) return badRequest(r.error);
  return reply({ results: await recallMemories(viewer.id, r.value.q, { project, limit: r.value.limit }) });
});

export const OPTIONS = preflight;
