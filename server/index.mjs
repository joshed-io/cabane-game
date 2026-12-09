// The game's server: static files, and a narrow door to one Cabane.
//
// A browser on another origin can't call Cabane's API (its CORS preflight is
// refused), so the client sends its requests here and this forwards them, with
// the person's own token, to the Cabane named in CABANE_URL. It keeps nothing:
// no token, no session, no cache of workspace content.
//
//   GET  /api/config                     which Cabane this server talks to
//   GET  /api/workspaces                 the workspaces the token reaches
//   POST /api/ops/:workspace/query       reads, forwarded as they are
//   POST /api/ops/:workspace/describe
//   POST /api/ops/:workspace/mutate      only the writes the game makes
//   GET  /api/image/:workspace?path=     an image's bytes
//
// Settings (environment):
//   CABANE_URL    the Cabane to talk to. Default https://app.cabane.ai
//   HOST, PORT    where to listen. Default 127.0.0.1:8787
//   CABANE_TOKEN  a token to use when a request brings none. Honoured only when
//                 listening on loopback, so a server others can reach never
//                 lends its own access to whoever opens the page.

import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const DIST = join(ROOT, 'dist');
const CABANE_URL = (process.env.CABANE_URL ?? 'https://app.cabane.ai').replace(/\/+$/, '');
const HOST = process.env.HOST ?? '127.0.0.1';
const PORT = Number(process.env.PORT ?? 8787);
const LOOPBACK = HOST === '127.0.0.1' || HOST === 'localhost' || HOST === '::1';
const SERVER_TOKEN = LOOPBACK ? bare(process.env.CABANE_TOKEN ?? '') : '';
if (process.env.CABANE_TOKEN && !LOOPBACK) {
  console.warn('CABANE_TOKEN is ignored: this server listens beyond loopback, so each visitor brings a token.');
}

/** The writes the game makes: a line of results appended to a file. */
const WRITES = new Set(['files.edit', 'files.write']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BODY = 256 * 1024;
const MAX_IMAGE = 30 * 1024 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.map': 'application/json',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function bare(token) {
  return token.replace(/^Bearer\s+/i, '').trim();
}

function tokenOf(req) {
  const header = req.headers.authorization;
  return (typeof header === 'string' && bare(header)) || SERVER_TOKEN;
}

function send(res, status, body, headers = {}) {
  const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  res.end(data);
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw Object.assign(new Error('body_too_large'), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function cabane(path, token, init = {}) {
  return fetch(`${CABANE_URL}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(30_000),
  });
}

/** Call one tool on Cabane's MCP server. It answers a single call with no session. */
async function mcpTool(token, name, args) {
  const res = await cabane('/api/mcp', token, {
    method: 'POST',
    headers: { Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  });
  if (!res.ok) throw Object.assign(new Error(`Cabane answered ${res.status}`), { status: res.status === 401 ? 401 : 502 });
  const text = await res.text();
  // The answer is JSON, or one JSON message inside an event stream.
  const payload = (res.headers.get('content-type') ?? '').includes('text/event-stream')
    ? text
        .split('\n')
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5).trim())
        .join('')
    : text;
  const message = JSON.parse(payload);
  if (message.error) throw Object.assign(new Error(message.error.message ?? 'mcp_error'), { status: 502 });
  const result = message.result ?? {};
  if (result.isError) {
    const said = result.content?.find((c) => c.type === 'text')?.text ?? 'tool_error';
    const status = /"error":"not_found"/.test(said) ? 404 : /not_a_binary_file/.test(said) ? 415 : 502;
    throw Object.assign(new Error(said.slice(0, 200)), { status });
  }
  if (result.structuredContent) return result.structuredContent;
  const said = result.content?.find((c) => c.type === 'text')?.text;
  return said ? JSON.parse(said) : {};
}

async function handleApi(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean); // ['api', ...]

  if (req.method === 'GET' && url.pathname === '/api/config') {
    return send(res, 200, { cabaneUrl: CABANE_URL, serverToken: Boolean(SERVER_TOKEN) });
  }

  const token = tokenOf(req);
  if (!token) return send(res, 401, { error: 'unauthenticated' });

  if (req.method === 'GET' && url.pathname === '/api/workspaces') {
    const listed = await mcpTool(token, 'list_workspaces', {});
    const workspaces = (listed.workspaces ?? []).map((w) => ({ id: w.id, name: w.name, slug: w.slug, url: w.url }));
    return send(res, 200, { user: listed.user ? { name: listed.user.name } : null, workspaces });
  }

  if (parts[1] === 'ops' && req.method === 'POST' && parts.length === 4) {
    const [, , workspace, verb] = parts;
    if (!UUID.test(workspace)) return send(res, 400, { error: 'invalid_id' });
    if (!['query', 'describe', 'mutate'].includes(verb)) return send(res, 404, { error: 'not_found' });
    const body = await readBody(req);
    if (verb === 'mutate') {
      let op;
      try {
        op = JSON.parse(body).op;
      } catch {
        return send(res, 400, { error: 'invalid_json' });
      }
      if (!WRITES.has(op)) {
        return send(res, 200, { ok: false, error: { kind: 'refused', code: 'not_a_game_write', message: `This server doesn't forward ${String(op)}.` } });
      }
    }
    const upstream = await cabane(`/api/workspaces/${workspace}/ops/${verb}`, token, { method: 'POST', body });
    return send(res, upstream.status, await upstream.text());
  }

  if (parts[1] === 'image' && req.method === 'GET' && parts.length === 3) {
    const workspace = parts[2];
    const path = url.searchParams.get('path') ?? '';
    if (!UUID.test(workspace) || !path.startsWith('/')) return send(res, 400, { error: 'bad_request' });
    // Cabane's operations return no image bytes: its MCP server's `read_binary`
    // gives a short-lived link to them, which is fetched here and passed on.
    const file = await mcpTool(token, 'read_binary', { workspaceId: workspace, path });
    if (!file.downloadUrl || !String(file.mime ?? '').startsWith('image/')) return send(res, 415, { error: 'not_an_image' });
    if (Number(file.size) > MAX_IMAGE) return send(res, 413, { error: 'image_too_large' });
    const bytes = await fetch(file.downloadUrl, { signal: AbortSignal.timeout(60_000) });
    if (!bytes.ok) return send(res, 502, { error: 'image_fetch_failed' });
    return send(res, 200, Buffer.from(await bytes.arrayBuffer()), {
      'Content-Type': file.mime,
      'Cache-Control': 'private, max-age=600',
    });
  }

  return send(res, 404, { error: 'not_found' });
}

function serveStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'method_not_allowed' });
  if (!existsSync(DIST)) return send(res, 503, 'The client is not built yet. Run `pnpm build`.', { 'Content-Type': 'text/plain; charset=utf-8' });
  let rel;
  try {
    rel = normalize(decodeURIComponent(url.pathname));
  } catch {
    return send(res, 400, { error: 'bad_path' });
  }
  let file = join(DIST, rel);
  if (!file.startsWith(DIST)) return send(res, 400, { error: 'bad_path' });
  // Anything that isn't a file is the app itself.
  if (!existsSync(file) || !statSync(file).isFile()) {
    if (extname(rel)) return send(res, 404, { error: 'not_found' });
    file = join(DIST, 'index.html');
  }
  const type = MIME[extname(file)] ?? 'application/octet-stream';
  const hashed = file.includes(`${join(DIST, 'assets')}`);
  res.writeHead(200, {
    'Content-Type': type,
    'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  });
  if (req.method === 'HEAD') return res.end();
  createReadStream(file).pipe(res);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) await handleApi(req, res, url);
    else serveStatic(req, res, url);
  } catch (e) {
    const status = Number.isInteger(e?.status) ? e.status : e?.name === 'TimeoutError' ? 504 : 502;
    // The message can quote Cabane, never the token: nothing here logs a header.
    console.error(`${req.method} ${url.pathname} -> ${status}: ${e?.message ?? e}`);
    const error = status === 401 ? 'unauthenticated' : status === 404 ? 'not_found' : status === 415 ? 'not_an_image' : 'upstream_failed';
    if (!res.headersSent) send(res, status, { error });
    else res.end();
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Walkable Cabane on http://${HOST}:${PORT} -> ${CABANE_URL}${SERVER_TOKEN ? ' (using CABANE_TOKEN)' : ''}`);
});
