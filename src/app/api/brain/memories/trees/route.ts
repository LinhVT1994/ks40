import { brainRoute } from '@/features/brain/server/route';
import { preflight, reply } from '@/features/brain/server/http';
import { memoryTreeRoots } from '@/features/brain/server/store';

/** The memories that start a decision tree: they have "branch" links and are no one's branch. */
export const GET = brainRoute<object>(async (_req, viewer) => reply({ roots: await memoryTreeRoots(viewer.id) }));

export const OPTIONS = preflight;
