import { parseMemoryCreate } from '@/features/brain/lib/input';
import { brainRoute } from '@/features/brain/server/route';
import { badRequest, isReply, preflight, readJson, reply } from '@/features/brain/server/http';
import { replaceMemory } from '@/features/brain/server/store';

type P = { id: string };

/**
 * Replace a memory with a newer one: { title, content, kind?, tags?, source? }. The new memory takes the old one's
 * project, key, pin and place in decision trees, gets its reasons, and is linked "supersedes" to it; the old one
 * stays as history (left out of lists by default). 201 { memory, replaced: <old id> }.
 */
export const POST = brainRoute<P>(async (req, viewer, { id }) => {
  const read = await readJson(req);
  if (isReply(read)) return read;
  // Only these fields: the new memory's project, key and links come from the old one.
  const b = read.body;
  const body = b && typeof b === 'object' && !Array.isArray(b)
    ? (({ title, content, kind, tags, source }: Record<string, unknown>) => ({ title, content, kind, tags, source }))(b as Record<string, unknown>)
    : b;
  const m = parseMemoryCreate(body);
  if (!m.ok) return badRequest(m.error);
  const memory = await replaceMemory(viewer.id, id, { title: m.value.title, content: m.value.content, kind: m.value.kind, tags: m.value.tags, source: m.value.source });
  return reply({ memory, replaced: id }, 201);
});

export const OPTIONS = preflight;
