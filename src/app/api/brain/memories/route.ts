import { parseListQuery, parseMemoryCreate, parseMemoryQuery } from '@/features/brain/lib/input';
import { brainRoute } from '@/features/brain/server/route';
import { badRequest, isReply, preflight, readJson, reply } from '@/features/brain/server/http';
import { findSimilarMemories, listMemories, saveMemory } from '@/features/brain/server/store';

/**
 * Memories: what agents and tools should remember between sessions.
 * GET  ?project=<id>|global ?shared=false ?q= ?kind= ?tag= ?pinned=true ?unreviewed=true ?stale=true
 *      ?superseded=include|only ?since= ?until= ?limit= ?cursor=
 * POST { title, content, kind?, tags?, pinned?, project?, session?, key?, source? }: 201 when created,
 *      200 when a memory with the same key (in the same project, or shared) was updated. A new one comes with
 *      `similar`: memories on what looks like the same topic.
 */
export const GET = brainRoute<object>(async (req, viewer) => {
  const q = parseListQuery(req.nextUrl.searchParams);
  if (!q.ok) return badRequest(q.error);
  const m = parseMemoryQuery(req.nextUrl.searchParams);
  if (!m.ok) return badRequest(m.error);
  return reply(await listMemories(viewer.id, q.value, m.value));
});

export const POST = brainRoute<object>(async (req, viewer) => {
  const read = await readJson(req);
  if (isReply(read)) return read;
  const m = parseMemoryCreate(read.body);
  if (!m.ok) return badRequest(m.error);
  const r = await saveMemory(viewer.id, m.value);
  // A new memory that looks like one already there: say so, so the agent can merge them.
  const similar = r.created ? await findSimilarMemories(viewer.id, r.memory.title, r.memory.project?.id ?? null, r.memory.id) : [];
  return reply({ memory: r.memory, created: r.created, similar }, r.created ? 201 : 200);
});

export const OPTIONS = preflight;
