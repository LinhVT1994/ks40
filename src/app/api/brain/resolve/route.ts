import { parseResolve } from '@/features/brain/lib/input';
import { brainRoute } from '@/features/brain/server/route';
import { badRequest, isReply, preflight, readJson, reply } from '@/features/brain/server/http';
import { resolveProject } from '@/features/brain/server/store';

/** Find the caller's project from fingerprints (Revit UniqueId, git remote…), or create it. */
export const POST = brainRoute(async (req, viewer) => {
  const read = await readJson(req);
  if (isReply(read)) return read;
  const input = parseResolve(read.body);
  if (!input.ok) return badRequest(input.error);
  const r = await resolveProject(viewer.id, input.value);
  return reply(r, r.created ? 201 : 200);
});
export const OPTIONS = preflight;
