import { parseIdempotencyKey, parseListQuery, parseRecords, parseSessionKey } from '@/features/brain/lib/input';
import { brainRoute } from '@/features/brain/server/route';
import { badRequest, isReply, preflight, readJson, reply } from '@/features/brain/server/http';
import { addRecords, listRecords } from '@/features/brain/server/store';

type P = { project: string };

/**
 * Records of the project, newest first. ?session=<key> for one session, ?loose=1 for those in no session,
 * plus ?kind= ?where=field:value ?since= ?until= ?limit= ?cursor= ?order=asc|desc.
 */
export const GET = brainRoute<P>(async (req, viewer, { project }) => {
  const sp = req.nextUrl.searchParams;
  const q = parseListQuery(sp);
  if (!q.ok) return badRequest(q.error);
  return reply(await listRecords(viewer.id, project, q.value, sp.get('loose') === '1' ? 'loose' : 'all'));
});

/** Store one JSON object or a list of them (?session=<key> files them under that session). */
export const POST = brainRoute<P>(async (req, viewer, { project }) => {
  const key = parseIdempotencyKey(req.headers.get('idempotency-key'));
  if (!key.ok) return badRequest(key.error);
  let session: string | null = null;
  if (req.nextUrl.searchParams.get('session')) {
    const s = parseSessionKey(req.nextUrl.searchParams.get('session'));
    if (!s.ok) return badRequest(s.error);
    session = s.value;
  }
  const read = await readJson(req);
  if (isReply(read)) return read;
  const items = parseRecords(read.body);
  if (!items.ok) return badRequest(items.error);
  return reply(await addRecords(viewer.id, project, session, items.value, key.value), 201);
});
export const OPTIONS = preflight;
