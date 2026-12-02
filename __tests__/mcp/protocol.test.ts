import { describe, expect, it } from 'vitest';
import { ERR, LATEST_VERSION, ToolInputError, handleMessage, optInt, slugFrom, text, type Tool } from '@/features/mcp/server/protocol';

const info = { name: 'lenote', title: 'Lenote', version: '1.0.0', instructions: 'hi' };
const echo: Tool = {
  name: 'echo', title: 'Echo', description: 'Echo back',
  inputSchema: { type: 'object', properties: { s: { type: 'string' } } },
  run: async args => {
    if (args.s === 'bad') throw new ToolInputError('bad input');
    if (args.s === 'boom') throw new Error('db down');
    return text(String(args.s));
  },
};
const call = (msg: unknown) => handleMessage(msg, [echo], info);

describe('MCP protocol', () => {
  it('negotiates the protocol version', async () => {
    const ok = await call({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
    expect(ok).toMatchObject({ id: 1, result: { protocolVersion: '2025-06-18', serverInfo: { name: 'lenote' }, capabilities: { tools: {} } } });
    const unknown = await call({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } });
    expect(unknown).toMatchObject({ result: { protocolVersion: LATEST_VERSION } });
  });

  it('does not answer notifications', async () => {
    expect(await call({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull();
  });

  it('lists tools as read-only, without their handlers', async () => {
    const r = await call({ jsonrpc: '2.0', id: 'a', method: 'tools/list' });
    const tools = (r as { result: { tools: Record<string, unknown>[] } }).result.tools;
    expect(tools).toHaveLength(1);
    expect(tools[0]).toMatchObject({ name: 'echo', annotations: { readOnlyHint: true, destructiveHint: false } });
    expect(tools[0]).not.toHaveProperty('run');
  });

  it('runs tools and reports their errors as tool results', async () => {
    expect(await call({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'echo', arguments: { s: 'hi' } } }))
      .toEqual({ jsonrpc: '2.0', id: 3, result: { content: [{ type: 'text', text: 'hi' }] } });
    expect(await call({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'echo', arguments: { s: 'bad' } } }))
      .toMatchObject({ result: { isError: true, content: [{ text: 'bad input' }] } });
    // Internal errors don't leak their message.
    const boom = await call({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'echo', arguments: { s: 'boom' } } });
    expect(JSON.stringify(boom)).not.toContain('db down');
    expect(boom).toMatchObject({ result: { isError: true } });
  });

  it('rejects unknown tools, unknown methods and malformed messages', async () => {
    expect(await call({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'nope' } })).toMatchObject({ error: { code: ERR.invalidParams } });
    expect(await call({ jsonrpc: '2.0', id: 7, method: 'sampling/createMessage' })).toMatchObject({ error: { code: ERR.methodNotFound } });
    expect(await call({ id: 8, method: 'ping' })).toMatchObject({ error: { code: ERR.invalidRequest } });
    expect(await call('x')).toMatchObject({ id: null, error: { code: ERR.invalidRequest } });
    expect(await call({ jsonrpc: '2.0', id: { x: 1 }, method: 'ping' })).toMatchObject({ id: null, error: { code: ERR.invalidRequest } });
  });
});

describe('argument helpers', () => {
  it('accepts a slug or a lenote URL', () => {
    expect(slugFrom('lam-chu-typescript', 'article')).toBe('lam-chu-typescript');
    expect(slugFrom('https://lenote.dev/article/lam-chu-typescript?x=1#h', 'article')).toBe('lam-chu-typescript');
    expect(slugFrom('https://lenote.dev/glossary/ti%E1%BA%BFng-vi%E1%BB%87t', 'glossary')).toBe('tiếng-việt');
    expect(() => slugFrom('../../etc/passwd', 'article')).toThrow(ToolInputError);
    expect(() => slugFrom('a b', 'article')).toThrow(ToolInputError);
  });

  it('clamps integers and rejects non-integers', () => {
    expect(optInt({}, 'limit', 1, 20, 10)).toBe(10);
    expect(optInt({ limit: 500 }, 'limit', 1, 20, 10)).toBe(20);
    expect(optInt({ limit: '3' }, 'limit', 1, 20, 10)).toBe(3);
    expect(() => optInt({ limit: 2.5 }, 'limit', 1, 20, 10)).toThrow(ToolInputError);
  });
});
