// The game's server under Node: static files, and the door to one Cabane that
// server/api.mjs describes. worker/index.mjs is the same widget on Cloudflare
// Workers.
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
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { DEFAULT_CABANE_URL, bare, createApi } from './api.mjs';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const DIST = join(ROOT, 'dist');
const CABANE_URL = (process.env.CABANE_URL ?? DEFAULT_CABANE_URL).replace(/\/+$/, '');
const HOST = process.env.HOST ?? '127.0.0.1';
const PORT = Number(process.env.PORT ?? 8787);
const LOOPBACK = HOST === '127.0.0.1' || HOST === 'localhost' || HOST === '::1';
const SERVER_TOKEN = LOOPBACK ? bare(process.env.CABANE_TOKEN ?? '') : '';
if (process.env.CABANE_TOKEN && !LOOPBACK) {
  console.warn('CABANE_TOKEN is ignored: this server listens beyond loopback, so each visitor brings a token.');
}

const api = createApi({ cabaneUrl: CABANE_URL, serverToken: SERVER_TOKEN });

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
  const response = await api(request);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  if (!response.body) return res.end();
  Readable.fromWeb(response.body)
    .on('error', () => res.destroy())
    .pipe(res);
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
    if (url.pathname.startsWith('/api/')) await serveApi(req, res, url);
    else serveStatic(req, res, url);
  } catch (e) {
    console.error(`${req.method} ${url.pathname} -> 502: ${e?.message ?? e}`);
    if (!res.headersSent) send(res, 502, { error: 'upstream_failed' });
    else res.end();
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Walkable Cabane on http://${HOST}:${PORT} -> ${CABANE_URL}${SERVER_TOKEN ? ' (using CABANE_TOKEN)' : ''}`);
});
