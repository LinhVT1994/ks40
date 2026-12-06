import { parseMemoryCreate } from '@/features/brain/lib/input';
import { brainRoute } from '@/features/brain/server/route';
import { badRequest, isReply, preflight, readJson, reply } from '@/features/brain/server/http';
import { overrideMemory, withOverrides } from '@/features/brain/server/store';

type P = { id: string };

/**
 * A project's own version of a shared memory: { project, title, content, kind?, tags?, source? }. It gets the shared
 * memory's key (one is made if it has none), so in that project lists and recall use it instead of the shared one;
 * other projects keep the shared one. 201 when created, 200 when the project's version was updated.
 */
export const POST = brainRoute<P>(async (req, viewer, { id }) => {
  const read = await readJson(req);
  if (isReply(read)) return read;
  const b = read.body;
  if (!b || typeof b !== 'object' || Array.isArray(b)) return badRequest('Send a JSON object');
  const { project, title, content, kind, tags, source } = b as Record<string, unknown>;
  if (typeof project !== 'string' || !project.trim() || project === 'global') return badRequest('project: the id of the project this version is for');
  const m = parseMemoryCreate({ title, content, kind, tags, source });
  if (!m.ok) return badRequest(m.error);
  const r = await overrideMemory(viewer.id, id, { project: project.trim(), title: m.value.title, content: m.value.content, kind: m.value.kind, tags: m.value.tags, source: m.value.source });
  const [memory] = await withOverrides(viewer.id, [r.memory]);
  return reply({ memory, created: r.created }, r.created ? 201 : 200);
});

export const OPTIONS = preflight;
