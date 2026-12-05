import { parseProjectPatch } from '@/features/brain/lib/input';
import { brainRoute } from '@/features/brain/server/route';
import { badRequest, isReply, noContent, preflight, readJson, reply } from '@/features/brain/server/http';
import { deleteProject, getProject, updateProject } from '@/features/brain/server/store';

type P = { project: string };

export const GET = brainRoute<P>(async (_req, viewer, { project }) => reply(await getProject(viewer.id, project)));

/** Rename the project or set its status ({ "name": …, "status": … }). */
export const PATCH = brainRoute<P>(async (req, viewer, { project }) => {
  const read = await readJson(req);
  if (isReply(read)) return read;
  const patch = parseProjectPatch(read.body);
  if (!patch.ok) return badRequest(patch.error);
  return reply(await updateProject(viewer.id, project, patch.value));
});

/** Delete the project with all its sessions, records, logs and fingerprints. */
export const DELETE = brainRoute<P>(async (_req, viewer, { project }) => {
  await deleteProject(viewer.id, project);
  return noContent();
});
export const OPTIONS = preflight;
