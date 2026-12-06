import { brainRoute } from '@/features/brain/server/route';
import { preflight, reply } from '@/features/brain/server/http';
import { traceMemory } from '@/features/brain/server/store';

type P = { id: string };

/**
 * Why this memory exists and what came of it: `why` walks back along "causes" and "branch" links, `leadsTo`
 * forward along "causes", `current` is the newest memory that replaces it (null if none). Steps carry their depth
 * and the step they hang from (`parent`), so the chain can be drawn.
 */
export const GET = brainRoute<P>(async (_req, viewer, { id }) => reply(await traceMemory(viewer.id, id)));

export const OPTIONS = preflight;
