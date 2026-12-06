import { brainRoute } from '@/features/brain/server/route';
import { noContent, preflight, reply } from '@/features/brain/server/http';
import { deleteFile, getFile } from '@/features/brain/server/store';

type P = { project: string; id: string };

/** The file's details; its bytes are at …/content. */
export const GET = brainRoute<P>(async (_req, viewer, { project, id }) => reply((await getFile(viewer.id, project, id)).file));

export const DELETE = brainRoute<P>(async (_req, viewer, { project, id }) => {
  await deleteFile(viewer.id, project, id);
  return noContent();
});
export const OPTIONS = preflight;
