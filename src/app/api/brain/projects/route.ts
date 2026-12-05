import { parseListQuery, parseProjectCreate } from '@/features/brain/lib/input';
import { brainRoute } from '@/features/brain/server/route';
import { badRequest, isReply, preflight, readJson, reply } from '@/features/brain/server/http';
import { createProject, listProjects } from '@/features/brain/server/store';

/** The caller's projects, most recently active first (?q= searches names). */
export const GET = brainRoute(async (req, viewer) => {
  const q = parseListQuery(req.nextUrl.searchParams);
  if (!q.ok) return badRequest(q.error);
  return reply(await listProjects(viewer.id, q.value));
});

/** Create a project by name (fingerprints optional). Clients that can fingerprint should use /resolve. */
export const POST = brainRoute(async (req, viewer) => {
  const read = await readJson(req);
  if (isReply(read)) return read;
  const input = parseProjectCreate(read.body);
  if (!input.ok) return badRequest(input.error);
  return reply(await createProject(viewer.id, input.value), 201);
});
export const OPTIONS = preflight;
