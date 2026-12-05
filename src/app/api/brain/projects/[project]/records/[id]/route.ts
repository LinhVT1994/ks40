import { brainRoute } from '@/features/brain/server/route';
import { noContent, preflight, reply } from '@/features/brain/server/http';
import { deleteRecord, getRecord } from '@/features/brain/server/store';

type P = { project: string; id: string };

export const GET = brainRoute<P>(async (_req, viewer, { project, id }) => reply(await getRecord(viewer.id, project, id)));

export const DELETE = brainRoute<P>(async (_req, viewer, { project, id }) => {
  await deleteRecord(viewer.id, project, id);
  return noContent();
});
export const OPTIONS = preflight;
