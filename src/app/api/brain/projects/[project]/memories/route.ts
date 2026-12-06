import { parseListQuery, parseMemoryCreate, parseMemoryQuery } from '@/features/brain/lib/input';
import { brainRoute } from '@/features/brain/server/route';
import { badRequest, isReply, preflight, readJson, reply } from '@/features/brain/server/http';
import { findSimilarMemories, listMemories, saveMemory } from '@/features/brain/server/store';

type P = { project: string };

/**
 * What an agent should read before working on the project: its memories and the shared ones (?shared=false for
 * the project's only), pinned first. Takes the same filters as GET /memories.
 */
export const GET = brainRoute<P>(async (req, viewer, { project }) => {
  const q = parseListQuery(req.nextUrl.searchParams);
  if (!q.ok) return badRequest(q.error);
  const m = parseMemoryQuery(req.nextUrl.searchParams);
  if (!m.ok) return badRequest(m.error);
  return reply(await listMemories(viewer.id, q.value, { ...m.value, project }));
});

/** Remember something for this project: the body of POST /memories, without "project". */
export const POST = brainRoute<P>(async (req, viewer, { project }) => {
  const read = await readJson(req);
  if (isReply(read)) return read;
  const body = read.body && typeof read.body === 'object' && !Array.isArray(read.body) ? { ...read.body, project } : read.body;
  const m = parseMemoryCreate(body);
  if (!m.ok) return badRequest(m.error);
  const r = await saveMemory(viewer.id, m.value);
  // A new memory that looks like one already there: say so, so the agent can merge them.
  const similar = r.created ? await findSimilarMemories(viewer.id, r.memory.title, r.memory.project?.id ?? null, r.memory.id) : [];
  return reply({ memory: r.memory, created: r.created, similar }, r.created ? 201 : 200);
});

export const OPTIONS = preflight;
