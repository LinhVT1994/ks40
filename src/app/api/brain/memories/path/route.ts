import { brainRoute } from '@/features/brain/server/route';
import { badRequest, preflight, reply } from '@/features/brain/server/http';
import { memoryPath } from '@/features/brain/server/store';

/**
 * How two memories connect: ?from=<id>&to=<id>. The cheapest path through links, then shared tags, then shared
 * projects; each step says what it went through (`via`). { path: null } when nothing connects them.
 */
export const GET = brainRoute<object>(async (req, viewer) => {
  const sp = req.nextUrl.searchParams;
  const from = sp.get('from'), to = sp.get('to');
  if (!from || !to) return badRequest('from and to (memory ids) are required');
  return reply({ path: await memoryPath(viewer.id, from, to) });
});

export const OPTIONS = preflight;
