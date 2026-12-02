/*
 * A minimal, stateless MCP server over Streamable HTTP: every POST carries one JSON-RPC
 * message and gets a plain JSON reply. No sessions or server-initiated streams, which is all
 * a read-only tool server needs. Kept free of DB code so it can be tested on its own.
 */

export const SUPPORTED_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'] as const;
export const LATEST_VERSION = SUPPORTED_VERSIONS[0];

export type JsonSchema = { type: 'object'; properties: Record<string, unknown>; required?: string[]; additionalProperties?: boolean };

export type ToolResult = { content: { type: 'text'; text: string }[]; isError?: boolean };

export type Tool = {
  name: string;
  title: string;
  description: string;
  inputSchema: JsonSchema;
  /** Hints for clients; tools are read-only unless they say otherwise. */
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean };
  run: (args: Record<string, unknown>) => Promise<ToolResult>;
};

export type ServerInfo = { name: string; title: string; version: string; instructions: string };

type Id = string | number;
type Message = { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown };
export type RpcResponse =
  | { jsonrpc: '2.0'; id: Id | null; result: unknown }
  | { jsonrpc: '2.0'; id: Id | null; error: { code: number; message: string } };

export const ERR = { parse: -32700, invalidRequest: -32600, methodNotFound: -32601, invalidParams: -32602, internal: -32603 } as const;

/** Thrown by a tool for bad input; reported to the model as a tool error it can correct. */
export class ToolInputError extends Error {}

const fail = (id: Id | null, code: number, message: string): RpcResponse => ({ jsonrpc: '2.0', id, error: { code, message } });
const isId = (v: unknown): v is Id => typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v));

export const text = (t: string, isError = false): ToolResult => ({ content: [{ type: 'text', text: t }], ...(isError && { isError }) });

/** Handle one JSON-RPC message. Returns null for notifications (no reply expected). */
export async function handleMessage(msg: unknown, tools: Tool[], info: ServerInfo): Promise<RpcResponse | null> {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return fail(null, ERR.invalidRequest, 'Invalid request');
  const { jsonrpc, id, method, params } = msg as Message;
  if (jsonrpc !== '2.0' || typeof method !== 'string') return fail(isId(id) ? id : null, ERR.invalidRequest, 'Invalid request');
  // A notification (no id), such as notifications/initialized: nothing to reply.
  if (id === undefined) return null;
  if (!isId(id)) return fail(null, ERR.invalidRequest, 'Invalid id');
  const p = (params && typeof params === 'object' ? params : {}) as Record<string, unknown>;

  switch (method) {
    case 'initialize': {
      const asked = typeof p.protocolVersion === 'string' ? p.protocolVersion : '';
      const protocolVersion = (SUPPORTED_VERSIONS as readonly string[]).includes(asked) ? asked : LATEST_VERSION;
      return {
        jsonrpc: '2.0', id,
        result: {
          protocolVersion,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: info.name, title: info.title, version: info.version },
          instructions: info.instructions,
        },
      };
    }
    case 'ping':
      return { jsonrpc: '2.0', id, result: {} };
    case 'tools/list':
      return {
        jsonrpc: '2.0', id,
        result: {
          tools: tools.map(({ name, title, description, inputSchema, annotations }) => ({
            name, title, description, inputSchema,
            annotations: { title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false, ...annotations },
          })),
        },
      };
    case 'tools/call': {
      const tool = tools.find(t => t.name === p.name);
      if (!tool) return fail(id, ERR.invalidParams, `Unknown tool: ${String(p.name)}`);
      const args = p.arguments && typeof p.arguments === 'object' && !Array.isArray(p.arguments) ? (p.arguments as Record<string, unknown>) : {};
      try {
        return { jsonrpc: '2.0', id, result: await tool.run(args) };
      } catch (e) {
        if (e instanceof ToolInputError) return { jsonrpc: '2.0', id, result: text(e.message, true) };
        console.error('[mcp] tool failed', tool.name, e);
        return { jsonrpc: '2.0', id, result: text('Lỗi máy chủ khi chạy công cụ. Thử lại sau.', true) };
      }
    }
    // Clients may probe for these; an empty list is better than an error.
    case 'resources/list':
      return { jsonrpc: '2.0', id, result: { resources: [] } };
    case 'prompts/list':
      return { jsonrpc: '2.0', id, result: { prompts: [] } };
    default:
      return fail(id, ERR.methodNotFound, `Method not found: ${method}`);
  }
}

/* ── Argument helpers ─────────────────────────────────────────── */

export function optString(args: Record<string, unknown>, key: string, max = 200): string | undefined {
  const v = args[key];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'string') throw new ToolInputError(`"${key}" phải là chuỗi.`);
  const s = v.trim();
  if (s.length > max) throw new ToolInputError(`"${key}" dài tối đa ${max} ký tự.`);
  return s || undefined;
}

export function reqString(args: Record<string, unknown>, key: string, max = 200): string {
  const s = optString(args, key, max);
  if (!s) throw new ToolInputError(`Thiếu "${key}".`);
  return s;
}

export function optInt(args: Record<string, unknown>, key: string, min: number, max: number, fallback: number): number {
  const v = args[key];
  if (v === undefined || v === null) return fallback;
  const n = typeof v === 'string' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isInteger(n)) throw new ToolInputError(`"${key}" phải là số nguyên.`);
  return Math.min(max, Math.max(min, n));
}

/** Accept a bare slug or a full URL such as https://lenote.dev/article/<slug>. */
export function slugFrom(input: string, segment: string): string {
  const m = input.match(new RegExp(`/${segment}/([^/?#]+)`));
  const raw = m ? m[1] : input;
  let slug = raw;
  try { slug = decodeURIComponent(raw); } catch { /* keep raw */ }
  slug = slug.trim().replace(/^\/+|\/+$/g, '');
  if (!/^[\p{L}\p{N}_.-]{1,200}$/u.test(slug)) throw new ToolInputError(`Slug không hợp lệ: ${input}`);
  return slug;
}
