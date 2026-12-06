import type { NextRequest } from 'next/server';
import { corsPreflight, handleMcpPost, mcpGet } from '@/features/mcp/server/http';
import { BRAIN_MCP } from '@/features/brain/server/mcp';

/**
 * Lenote Brain's own MCP server, separate from Lenote's (/api/mcp): recall, tree, memory, remember, projects on the
 * caller's Brain. Signing in is required (API key or OAuth, which this 401 starts).
 */
export const POST = (req: NextRequest) => handleMcpPost(req, { requireAuth: true, server: BRAIN_MCP });
export const GET = mcpGet;
export const OPTIONS = corsPreflight;
