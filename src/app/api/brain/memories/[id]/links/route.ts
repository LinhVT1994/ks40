import { parseLinkBody } from '@/features/brain/lib/input';
import { brainRoute } from '@/features/brain/server/route';
import { badRequest, isReply, preflight, readJson, reply } from '@/features/brain/server/http';
import { addMemoryLinks, memoryLinks } from '@/features/brain/server/store';

type P = { id: string };

/** The memory's links: `out` (this → other) and `in` (other → this), each with the memory at the other end. */
export const GET = brainRoute<P>(async (_req, viewer, { id }) => reply(await memoryLinks(viewer.id, id)));

/**
 * Link this memory to others. Body: one link or { "links": [ … ] }, a link being
 * { "to": <id>, "relation": "causes"|"supersedes"|"related"|"branch", "condition"? } (this → other) or
 * { "from": <id>, … } (other → this). Sending an existing link again only updates its condition.
 */
export const POST = brainRoute<P>(async (req, viewer, { id }) => {
  const read = await readJson(req);
  if (isReply(read)) return read;
  const links = parseLinkBody(read.body);
  if (!links.ok) return badRequest(links.error);
  return reply({ links: await addMemoryLinks(viewer.id, id, links.value) }, 201);
});

export const OPTIONS = preflight;
