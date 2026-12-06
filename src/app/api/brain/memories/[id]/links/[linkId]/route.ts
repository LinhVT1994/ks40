import { brainRoute } from '@/features/brain/server/route';
import { noContent, preflight } from '@/features/brain/server/http';
import { deleteMemoryLink } from '@/features/brain/server/store';

type P = { id: string; linkId: string };

export const DELETE = brainRoute<P>(async (_req, viewer, { id, linkId }) => {
  await deleteMemoryLink(viewer.id, id, linkId);
  return noContent();
});

export const OPTIONS = preflight;
