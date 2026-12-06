import { parseIdempotencyKey, parseListQuery, parseSessionKey } from '@/features/brain/lib/input';
import { brainRoute } from '@/features/brain/server/route';
import { badRequest, isReply, preflight, readUploads, reply } from '@/features/brain/server/http';
import { addFiles, listFiles } from '@/features/brain/server/store';

type P = { project: string };

/** Files of the project, newest first: ?session=<key> ?kind= ?q=<name> ?since= ?until= ?limit= ?cursor= ?order=. */
export const GET = brainRoute<P>(async (req, viewer, { project }) => {
  const q = parseListQuery(req.nextUrl.searchParams);
  if (!q.ok) return badRequest(q.error);
  return reply(await listFiles(viewer.id, project, q.value));
});

/**
 * Upload files (multipart/form-data, each in a "file" field; optional "kind", "note", "session").
 * ?session=<key> works too. An Idempotency-Key makes a retried upload return the files already stored.
 */
export const POST = brainRoute<P>(async (req, viewer, { project }) => {
  const key = parseIdempotencyKey(req.headers.get('idempotency-key'));
  if (!key.ok) return badRequest(key.error);
  const read = await readUploads(req);
  if (isReply(read)) return read;
  let session = read.session;
  const fromQuery = req.nextUrl.searchParams.get('session');
  if (!session && fromQuery) {
    const s = parseSessionKey(fromQuery);
    if (!s.ok) return badRequest(s.error);
    session = s.value;
  }
  return reply(await addFiles(viewer.id, project, session, read.files, key.value), 201);
});
export const OPTIONS = preflight;
