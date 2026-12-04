/*
 * A minimal, stateless MCP server over Streamable HTTP: every POST carries one JSON-RPC
 * message and gets a plain JSON reply. No sessions or server-initiated streams, which is all
 * a read-only tool server needs. Kept free of DB code so it can be tested on its own.
 */

export const SUPPORTED_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'] as const;
export const LATEST_VERSION = SUPPORTED_VERSIONS[0];

export type JsonSchema = { type: 'object'; properties: Record<string, unknown>; required?: string[]; additionalProperties?: boolean };

/** `structuredContent` feeds a tool's UI (MCP Apps); the text stays what the model reads. */
export type ToolResult = { content: { type: 'text'; text: string }[]; structuredContent?: Record<string, unknown>; isError?: boolean };

/** An HTML view a tool's result is shown in, for hosts that support MCP Apps (Claude.ai, Desktop, Cowork). */
export type UiResource = {
  uri: `ui://${string}`;
  name: string;
  description: string;
  html: string;
  /** Hosts block every outside origin unless listed here. */
  csp?: { resourceDomains?: string[]; connectDomains?: string[]; frameDomains?: string[] };
  prefersBorder?: boolean;
};
export const UI_MIME = 'text/html;profile=mcp-app';

export type Tool = {
  name: string;
  title: string;
  description: string;
  inputSchema: JsonSchema;
  /** Hints for clients; tools are read-only unless they say otherwise. */
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean };
  /** The `ui://` view to show this tool's result in (MCP Apps); text-only clients ignore it. */
  ui?: UiResource['uri'];
  /** JSON Schema of `structuredContent`. Clients such as Claude Code keep that data only for tools that declare one. */
  outputSchema?: Record<string, unknown>;
  /** Only the `ui` view calls it (MCP Apps `visibility: ["app"]`); hosts that know this hide it from the model. */
  appOnly?: boolean;
  run: (args: Record<string, unknown>) => Promise<ToolResult>;
};

/** An image clients may show for the server (MCP 2025-11-25 `icons`). */
export type Icon = { src: string; mimeType?: string; sizes?: string[] };
export type ServerInfo = { name: string; title: string; version: string; instructions: string; icons?: Icon[]; websiteUrl?: string };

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
export async function handleMessage(msg: unknown, tools: Tool[], info: ServerInfo, resources: UiResource[] = []): Promise<RpcResponse | null> {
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
          capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
          serverInfo: {
            name: info.name, title: info.title, version: info.version,
            ...(info.icons && { icons: info.icons }), ...(info.websiteUrl && { websiteUrl: info.websiteUrl }),
          },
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
          tools: tools.map(({ name, title, description, inputSchema, outputSchema, annotations, ui, appOnly }) => ({
            name, title, description, inputSchema,
            ...(outputSchema && { outputSchema }),
            annotations: { title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false, ...annotations },
            ...(ui && { _meta: { ui: { resourceUri: ui, ...(appOnly && { visibility: ['app'] }) } } }),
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
    case 'resources/list':
      return {
        jsonrpc: '2.0', id,
        result: { resources: resources.map(r => ({ uri: r.uri, name: r.name, description: r.description, mimeType: UI_MIME })) },
      };
    case 'resources/read': {
      const r = resources.find(x => x.uri === p.uri);
      if (!r) return fail(id, ERR.invalidParams, `Unknown resource: ${String(p.uri)}`);
      return {
        jsonrpc: '2.0', id,
        result: {
          contents: [{
            uri: r.uri, mimeType: UI_MIME, text: r.html,
            _meta: { ui: { ...(r.csp && { csp: r.csp }), ...(r.prefersBorder !== undefined && { prefersBorder: r.prefersBorder }) } },
          }],
        },
      };
    }
    case 'resources/templates/list':
      return { jsonrpc: '2.0', id, result: { resourceTemplates: [] } };
    // Clients may probe for this; an empty list is better than an error.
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
