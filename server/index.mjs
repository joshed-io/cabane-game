// worker/index.mjs is the same handler on Cloudflare Workers.
//
// Settings (environment):
//   HOST, PORT      where to listen. Default 127.0.0.1:8787
//   SECURE_COOKIES  1 to mark the session cookie Secure. It is by default on any
//                   address but loopback, where the page is plain http.

import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { send as sendDoorbell } from './send.mjs';
import { disk } from './disk.mjs';
import { maintain } from './files.mjs';
import { createApi } from './api.mjs';
import { openSqlite } from './sqlite.mjs';
import { createStore } from './store.mjs';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const DIST = join(ROOT, 'dist');
const HOST = process.env.HOST ?? '127.0.0.1';
const PORT = Number(process.env.PORT ?? 8787);
const LOOPBACK = HOST === '127.0.0.1' || HOST === 'localhost' || HOST === '::1';
const DATA = resolve(process.env.DATA_DIR ?? join(ROOT, '.data'));

mkdirSync(DATA, { recursive: true, mode: 0o700 });
const store = createStore(await openSqlite(join(DATA, 'game.db')));
const files = disk(join(DATA, 'files'));
await maintain(store.db, files);
setInterval(() => maintain(store.db, files).catch(() => console.error('File maintenance failed')), 300000).unref();
const api = createApi({
  files,
  store, send: sendDoorbell,
  secureCookies: process.env.SECURE_COOKIES ? process.env.SECURE_COOKIES === '1' : !LOOPBACK,
});

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.glb': 'model/gltf-binary',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.map': 'application/json',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

/** Hand a Node request to the web-standard API handler and write its answer back. */
async function serveApi(req, res, url) {
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (typeof value === 'string') headers.set(name, value);
  }
  const request = new Request(url, {
    method: req.method,
    headers,
    body: hasBody ? Readable.toWeb(req) : undefined,
    duplex: hasBody ? 'half' : undefined,
  });
  const response = await api(request, { waitUntil: () => {}, address: req.socket.remoteAddress ?? 'unknown' });
  res.writeHead(response.status, Object.fromEntries(response.headers));
  if (!response.body) return res.end();
  Readable.fromWeb(response.body)
    .on('error', () => res.destroy())
    .pipe(res);
}

function serveStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'method_not_allowed' });
  if (!existsSync(DIST))
    return send(res, 503, 'The client is not built yet. Run `pnpm build`.', { 'Content-Type': 'text/plain; charset=utf-8' });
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
  let url;
  try {
    url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  } catch {
    return send(res, 400, { error: 'bad_request' });
  }
  try {
    if (url.pathname === '/mcp' || url.pathname.startsWith('/api/')) await serveApi(req, res, url);
    else serveStatic(req, res, url);
  } catch (e) {
    if (url.pathname.includes('/pictures/')) console.error(`${req.method} picture -> 502`);
    else console.error(`${req.method} ${url.pathname} -> 502: ${e?.message ?? e}`);
    if (!res.headersSent) send(res, 502, { error: 'upstream_failed' });
    else res.end();
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Cabanon on http://${HOST}:${server.address().port}, accounts in ${DATA}`);
});
