import { brainRoute } from '@/features/brain/server/route';
import { badRequest, noContent, preflight } from '@/features/brain/server/http';
import { removeFingerprint } from '@/features/brain/server/store';

/** Forget a fingerprint that led to the wrong project (?value=…). */
export const DELETE = brainRoute<{ project: string }>(async (req, viewer, { project }) => {
  const value = req.nextUrl.searchParams.get('value')?.trim();
  if (!value) return badRequest('value is required: the fingerprint to remove');
  await removeFingerprint(viewer.id, project, value);
  return noContent();
});
export const OPTIONS = preflight;
