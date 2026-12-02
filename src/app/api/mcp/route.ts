import type { NextRequest } from 'next/server';
import { corsPreflight, handleMcpPost, mcpGet } from '@/features/mcp/server/http';

/** Lenote's MCP server: public tools for anyone, account tools with a bearer token. */
export const POST = (req: NextRequest) => handleMcpPost(req, { requireAuth: false });
export const GET = mcpGet;
export const OPTIONS = corsPreflight;
