import { parseListQuery } from '@/features/brain/lib/input';
import { brainRoute } from '@/features/brain/server/route';
import { badRequest, preflight, reply } from '@/features/brain/server/http';
import { listSessions } from '@/features/brain/server/store';

/** The project's chat sessions, most recent first (?q= searches titles and keys). */
export const GET = brainRoute<{ project: string }>(async (req, viewer, { project }) => {
  const q = parseListQuery(req.nextUrl.searchParams);
  if (!q.ok) return badRequest(q.error);
  return reply(await listSessions(viewer.id, project, q.value));
});
export const OPTIONS = preflight;
