import { tools, isObject } from './schema.mjs';
import { operate } from './operations.mjs';

const modern = '2026-07-28';
const legacy = ['2025-11-25', '2025-06-18', '2025-03-26'];
const supported = [modern, ...legacy];
const serverInfo = { name: 'cabane-game', version: '1.0.0' };
const capabilities = { tools: {} };
function headerName(value) {
  if (!value?.startsWith('=?base64?')) return value;
  if (!value.endsWith('?=')) return null;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(value.slice(9, -2)), (c) => c.charCodeAt(0)));
  } catch {
    return null;
  }
}

// Stateless JSON responses on Streamable HTTP. Older clients negotiate
// through initialize. Modern ones carry metadata on every request.
export async function mcp(req, db, source, origin, now, json, readBody) {
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  let id;
  const error = (status, code, message, data) => json(status, { jsonrpc: '2.0', id, error: { code, message, data } });
  if (!/^application\/json(?:;|$)/i.test(req.headers.get('content-type'))) return error(415, -32600, 'Send application/json');
  let msg;
  try {
    msg = JSON.parse(await readBody(req));
  } catch (e) {
    return error(e.status ?? 400, -32700, 'Send one JSON-RPC message under 256 KiB');
  }
  if (
    msg?.jsonrpc !== '2.0' ||
    typeof msg.method !== 'string' ||
    ('params' in msg && !isObject(msg.params)) ||
    ('id' in msg && typeof msg.id !== 'string' && !Number.isSafeInteger(msg.id))
  )
    return error(400, -32600, 'Invalid JSON-RPC message');
  id = msg.id;
  const { method, params = {} } = msg;
  const v = req.headers.get('mcp-protocol-version');
  const meta = params._meta;
  const version = meta?.['io.modelcontextprotocol/protocolVersion'];
  if (v && !supported.includes(v)) return error(400, -32022, 'Unsupported protocol version', { supported, requested: v });
  const current = v === modern || version !== undefined || method === 'server/discover';
  if (current) {
    if (
      !v ||
      v !== version ||
      req.headers.get('mcp-method') !== method ||
      (method === 'tools/call' && headerName(req.headers.get('mcp-name')) !== params.name)
    )
      return error(400, -32020, 'Match MCP-Protocol-Version, Mcp-Method and Mcp-Name to request metadata');
    if (id !== undefined && !isObject(meta?.['io.modelcontextprotocol/clientCapabilities']))
      return error(400, -32602, 'Include clientCapabilities in _meta');
  }
  if (id === undefined) return new Response(null, { status: 202 });
  const ok = (result) =>
    json(200, {
      jsonrpc: '2.0',
      id,
      result: current
        ? { resultType: 'complete', ...result, _meta: { 'io.modelcontextprotocol/serverInfo': serverInfo } }
        : result,
    });
  switch (method) {
    case 'initialize':
      if (!current)
        return ok({
          protocolVersion: legacy.includes(params.protocolVersion) ? params.protocolVersion : legacy[0],
          capabilities,
          serverInfo,
        });
      break;
    case 'server/discover':
      return ok({ supportedVersions: supported, capabilities });
    case 'ping':
      return ok({});
    case 'tools/list':
      return ok({ tools: Object.entries(tools).map(([name, def]) => ({ name, ...def })) });
    case 'tools/call': {
      if (typeof params.name !== 'string' || !Object.hasOwn(tools, params.name))
        return error(200, -32602, 'Choose a tool from tools/list');
      try {
        const result = await operate(db, source, params.name, params.arguments ?? {}, origin, now);
        return ok({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result });
      } catch (e) {
        if (!(e.status < 500)) return error(500, -32603, 'World operation failed');
        return ok({ isError: true, content: [{ type: 'text', text: e.message }] });
      }
    }
  }
  return error(current ? 404 : 200, -32601, 'Method not found');
}
