import 'server-only';

import type { NextRequest, NextResponse } from 'next/server';
import type { Viewer } from '@/features/mcp/server/auth';
import { logger } from '@/lib/logger';
import { BrainError } from './store';
import { isReply, problem, requireViewer } from './http';

/**
 * Wrap a /api/brain handler: sign the caller in, run it, and turn BrainError into its JSON reply.
 * Any other error is logged and answered with a plain 500, so internals never reach the client.
 */
export function brainRoute<P>(
  handler: (req: NextRequest, viewer: Viewer, params: P) => Promise<NextResponse>,
) {
  return async (req: NextRequest, ctx: { params: Promise<P> }) => {
    const viewer = await requireViewer(req);
    if (isReply(viewer)) return viewer;
    try {
      return await handler(req, viewer, await ctx.params);
    } catch (e) {
      if (e instanceof BrainError) return problem(e.status, e.code, e.message, e.extra);
      logger.error({ err: e, path: new URL(req.url).pathname }, 'brain api failed');
      return problem(500, 'server_error', 'Something went wrong on our side. Try again later.');
    }
  };
}
