import { brainRoute } from '@/features/brain/server/route';
import { preflight, reply } from '@/features/brain/server/http';
import { usage } from '@/features/brain/server/store';

/** Who the token belongs to, plus Brain usage and limits: "Signed in as …" in a client. */
export const GET = brainRoute(async (_req, viewer) =>
  reply({ user: { id: viewer.id, name: viewer.name, username: viewer.username }, ...(await usage(viewer.id)) }));
export const OPTIONS = preflight;
