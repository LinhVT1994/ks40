import { brainRoute } from '@/features/brain/server/route';
import { badRequest, isReply, preflight, readJson, reply } from '@/features/brain/server/http';
import { mergeProjects } from '@/features/brain/server/store';

/** Move everything of project { "from": "<id>" } into this one, then delete it. */
export const POST = brainRoute<{ project: string }>(async (req, viewer, { project }) => {
  const read = await readJson(req);
  if (isReply(read)) return read;
  const from = (read.body as { from?: unknown } | null)?.from;
  if (typeof from !== 'string' || !from) return badRequest('from is required: the id of the project to merge into this one');
  return reply(await mergeProjects(viewer.id, project, from));
});
export const OPTIONS = preflight;
