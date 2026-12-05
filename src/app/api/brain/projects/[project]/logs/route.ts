import { parseIdempotencyKey, parseListQuery, parseLogs, parseSessionKey } from '@/features/brain/lib/input';
import { brainRoute } from '@/features/brain/server/route';
import { badRequest, isReply, preflight, readJson, reply } from '@/features/brain/server/http';
import { addLogs, deleteLogs, listLogs } from '@/features/brain/server/store';

type P = { project: string };

/** Log lines, newest first: ?level=warn (and above) ?source= ?session= ?q= ?since= ?until= ?limit= ?cursor= ?order=. */
export const GET = brainRoute<P>(async (req, viewer, { project }) => {
  const q = parseListQuery(req.nextUrl.searchParams);
  if (!q.ok) return badRequest(q.error);
  return reply(await listLogs(viewer.id, project, q.value));
});

/** Add one log line or a list of up to 500. ?session=<key> is the default session for lines that name none. */
export const POST = brainRoute<P>(async (req, viewer, { project }) => {
  const idem = parseIdempotencyKey(req.headers.get('idempotency-key'));
  if (!idem.ok) return badRequest(idem.error);
  let session: string | null = null;
  if (req.nextUrl.searchParams.get('session')) {
    const s = parseSessionKey(req.nextUrl.searchParams.get('session'));
    if (!s.ok) return badRequest(s.error);
    session = s.value;
  }
  const read = await readJson(req);
  if (isReply(read)) return read;
  const items = parseLogs(read.body);
  if (!items.ok) return badRequest(items.error);
  return reply(await addLogs(viewer.id, project, session, items.value, idem.value), 201);
});

/** Delete log lines older than ?before=<time>, or all of them without it. */
export const DELETE = brainRoute<P>(async (req, viewer, { project }) => {
  const raw = req.nextUrl.searchParams.get('before');
  const before = raw ? new Date(raw) : null;
  if (before && Number.isNaN(before.getTime())) return badRequest('before must be an ISO 8601 time');
  return reply(await deleteLogs(viewer.id, project, before));
});
export const OPTIONS = preflight;
