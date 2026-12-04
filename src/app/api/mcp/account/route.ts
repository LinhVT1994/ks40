import type { NextRequest } from 'next/server';
import { corsPreflight, handleMcpPost, mcpGet } from '@/features/mcp/server/http';

/** The same MCP server, but signing in is required: OAuth clients connect here to get the login prompt. */
export const POST = (req: NextRequest) => handleMcpPost(req, { requireAuth: true });
export const GET = mcpGet;
export const OPTIONS = corsPreflight;
