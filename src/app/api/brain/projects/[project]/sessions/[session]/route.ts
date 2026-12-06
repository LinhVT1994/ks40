import { decodeSegment, parseIdempotencyKey, parseListQuery, parseRecords, parseSessionKey, parseSessionPatch } from '@/features/brain/lib/input';
import { brainRoute } from '@/features/brain/server/route';
import { badRequest, isReply, noContent, preflight, readJson, reply } from '@/features/brain/server/http';
import { addRecords, deleteSession, getSession, listRecords, updateSession } from '@/features/brain/server/store';

type P = { project: string; session: string };

/** The session and its records in order (oldest first; ?order=desc, ?kind=, ?limit=, ?cursor= as for records). */
export const GET = brainRoute<P>(async (req, viewer, { project, session }) => {
  const key = parseSessionKey(decodeSegment(session));
  if (!key.ok) return badRequest(key.error);
  const q = parseListQuery(req.nextUrl.searchParams, { defaultOrder: 'asc' });
  if (!q.ok) return badRequest(q.error);
  const s = await getSession(viewer.id, project, key.value);
  return reply({ session: s, records: await listRecords(viewer.id, project, q.value, { session: key.value }) });
});

/** Add records to the session, creating it on first use. Same body as POST …/records. */
export const POST = brainRoute<P>(async (req, viewer, { project, session }) => {
  const key = parseSessionKey(decodeSegment(session));
  if (!key.ok) return badRequest(key.error);
  const idem = parseIdempotencyKey(req.headers.get('idempotency-key'));
  if (!idem.ok) return badRequest(idem.error);
  const read = await readJson(req);
  if (isReply(read)) return read;
  const items = parseRecords(read.body);
  if (!items.ok) return badRequest(items.error);
  return reply(await addRecords(viewer.id, project, key.value, items.value, idem.value), 201);
});

/** Set the title, or mark the session ended ({ "title": …, "ended": true }). */
export const PATCH = brainRoute<P>(async (req, viewer, { project, session }) => {
  const key = parseSessionKey(decodeSegment(session));
  if (!key.ok) return badRequest(key.error);
  const read = await readJson(req);
  if (isReply(read)) return read;
  const patch = parseSessionPatch(read.body);
  if (!patch.ok) return badRequest(patch.error);
  return reply(await updateSession(viewer.id, project, key.value, patch.value));
});

/** Delete the session with its records and logs. */
export const DELETE = brainRoute<P>(async (_req, viewer, { project, session }) => {
  const key = parseSessionKey(decodeSegment(session));
  if (!key.ok) return badRequest(key.error);
  await deleteSession(viewer.id, project, key.value);
  return noContent();
});
export const OPTIONS = preflight;
