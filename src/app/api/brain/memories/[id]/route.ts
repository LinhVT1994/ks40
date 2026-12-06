import { parseMemoryPatch } from '@/features/brain/lib/input';
import { brainRoute } from '@/features/brain/server/route';
import { badRequest, isReply, noContent, preflight, readJson, reply } from '@/features/brain/server/http';
import { deleteMemory, getMemory, updateMemory } from '@/features/brain/server/store';

type P = { id: string };

export const GET = brainRoute<P>(async (_req, viewer, { id }) => reply({ memory: await getMemory(viewer.id, id) }));

/** Change any of title, content, kind, tags, pinned, project ("global" or null makes it shared). */
export const PATCH = brainRoute<P>(async (req, viewer, { id }) => {
  const read = await readJson(req);
  if (isReply(read)) return read;
  const patch = parseMemoryPatch(read.body);
  if (!patch.ok) return badRequest(patch.error);
  return reply({ memory: await updateMemory(viewer.id, id, patch.value) });
});

export const DELETE = brainRoute<P>(async (_req, viewer, { id }) => {
  await deleteMemory(viewer.id, id);
  return noContent();
});

export const OPTIONS = preflight;
