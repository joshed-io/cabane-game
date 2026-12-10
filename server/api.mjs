// The game's narrow door to one Cabane, written against web standards only
// (Request, Response, fetch), so the same code runs under Node
// (server/index.mjs) and on Cloudflare Workers (worker/index.mjs).
//
// A browser on another origin can't call Cabane's API (its CORS preflight is
// refused), so the client sends its requests here and this forwards them, with
// the person's own token, to one Cabane. It keeps nothing: no token, no
// session, no cache of workspace content.
//
//   GET  /api/config                     which Cabane this server talks to
//   GET  /api/workspaces                 the workspaces the token reaches
//   POST /api/ops/:workspace/query       reads, forwarded as they are
//   POST /api/ops/:workspace/describe
//   POST /api/ops/:workspace/mutate      only the writes the game makes
//   GET  /api/image/:workspace?path=     an image's bytes

export const DEFAULT_CABANE_URL = 'https://app.cabane.ai';

/** The writes the game makes: a line of results appended to a file. */
const WRITES = new Set(['files.edit', 'files.write']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BODY = 256 * 1024;
const MAX_IMAGE = 30 * 1024 * 1024;

export function bare(token) {
  return String(token ?? '')
    .replace(/^Bearer\s+/i, '')
    .trim();
}

function fail(status, message) {
  return Object.assign(new Error(message), { status });
}

function json(status, body, headers = {}) {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  });
}

/** The request's body as text, refused once it passes MAX_BODY. */
async function readBody(request) {
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) throw fail(413, 'body_too_large');
  if (!request.body) return '';
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) {
      await reader.cancel();
      throw fail(413, 'body_too_large');
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

/**
 * The handler for everything under /api/.
 *
 *   cabaneUrl    the Cabane to talk to
 *   serverToken  a token to use when a request brings none; leave empty on any
 *                server others can reach, or it lends its access to every visitor
 *   fetch        the fetch to call Cabane with (tests pass their own)
 *   log          where a failure is noted; it never receives a token
 */
export function createApi({ cabaneUrl = DEFAULT_CABANE_URL, serverToken = '', fetch: fetchImpl, log = console.error } = {}) {
  const CABANE_URL = String(cabaneUrl || DEFAULT_CABANE_URL).replace(/\/+$/, '');
  const SERVER_TOKEN = bare(serverToken);
  const call = fetchImpl ?? ((...args) => fetch(...args));

  function cabane(path, token, init = {}) {
    return call(`${CABANE_URL}${path}`, {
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
    if (!res.ok) throw fail(res.status === 401 ? 401 : 502, `Cabane answered ${res.status}`);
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
    if (message.error) throw fail(502, message.error.message ?? 'mcp_error');
    const result = message.result ?? {};
    if (result.isError) {
      const said = result.content?.find((c) => c.type === 'text')?.text ?? 'tool_error';
      throw fail(/"error":"not_found"/.test(said) ? 404 : 502, said.slice(0, 200));
    }
    if (result.structuredContent) return result.structuredContent;
    const said = result.content?.find((c) => c.type === 'text')?.text;
    return said ? JSON.parse(said) : {};
  }

  async function route(request, url) {
    const parts = url.pathname.split('/').filter(Boolean); // ['api', ...]
    const method = request.method;

    if (method === 'GET' && url.pathname === '/api/config') {
      return json(200, { cabaneUrl: CABANE_URL, serverToken: Boolean(SERVER_TOKEN) });
    }

    const token = bare(request.headers.get('authorization')) || SERVER_TOKEN;
    if (!token) return json(401, { error: 'unauthenticated' });

    if (method === 'GET' && url.pathname === '/api/workspaces') {
      const listed = await mcpTool(token, 'list_workspaces', {});
      const workspaces = (listed.workspaces ?? []).map((w) => ({ id: w.id, name: w.name, slug: w.slug, url: w.url }));
      return json(200, { user: listed.user ? { name: listed.user.name } : null, workspaces });
    }

    if (parts[1] === 'ops' && method === 'POST' && parts.length === 4) {
      const [, , workspace, verb] = parts;
      if (!UUID.test(workspace)) return json(400, { error: 'invalid_id' });
      if (!['query', 'describe', 'mutate'].includes(verb)) return json(404, { error: 'not_found' });
      const body = await readBody(request);
      if (verb === 'mutate') {
        let op;
        try {
          op = JSON.parse(body).op;
        } catch {
          return json(400, { error: 'invalid_json' });
        }
        if (!WRITES.has(op)) {
          return json(200, { ok: false, error: { kind: 'refused', code: 'not_a_game_write', message: `This server doesn't forward ${String(op)}.` } });
        }
      }
      const upstream = await cabane(`/api/workspaces/${workspace}/ops/${verb}`, token, { method: 'POST', body });
      return json(upstream.status, await upstream.text());
    }

    if (parts[1] === 'image' && method === 'GET' && parts.length === 3) {
      const workspace = parts[2];
      const path = url.searchParams.get('path') ?? '';
      if (!UUID.test(workspace) || !path.startsWith('/')) return json(400, { error: 'bad_request' });
      // `files.download` gives a short-lived signed address for the bytes, which
      // are fetched here and passed on: the browser never sees that address.
      const asked = await cabane(`/api/workspaces/${workspace}/ops/query`, token, { method: 'POST', body: JSON.stringify({ op: 'files.download', args: { path } }) });
      if (asked.status === 401) return json(401, { error: 'unauthenticated' });
      const answer = await asked.json().catch(() => null);
      if (!asked.ok || !answer?.ok) return json(answer?.error?.kind === 'not_found' ? 404 : 502, { error: answer?.error?.kind === 'not_found' ? 'not_found' : 'upstream_failed' });
      const file = answer.result ?? {};
      if (!file.downloadUrl || !String(file.mime ?? '').startsWith('image/')) return json(415, { error: 'not_an_image' });
      if (Number(file.size) > MAX_IMAGE) return json(413, { error: 'image_too_large' });
      const bytes = await call(file.downloadUrl, { signal: AbortSignal.timeout(60_000) });
      if (!bytes.ok) return json(502, { error: 'image_fetch_failed' });
      // Passed through as a stream: the image is never held whole in memory.
      return new Response(bytes.body, {
        status: 200,
        headers: {
          'Content-Type': file.mime,
          'Cache-Control': 'private, max-age=600',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    return json(404, { error: 'not_found' });
  }

  return async function handleApi(request) {
    const url = new URL(request.url);
    try {
      return await route(request, url);
    } catch (e) {
      const status = Number.isInteger(e?.status) ? e.status : e?.name === 'TimeoutError' ? 504 : 502;
      // The message can quote Cabane, never the token: nothing here logs a header.
      log(`${request.method} ${url.pathname} -> ${status}: ${e?.message ?? e}`);
      const error =
        status === 401 ? 'unauthenticated' : status === 404 ? 'not_found' : status === 413 ? 'body_too_large' : status === 415 ? 'not_an_image' : 'upstream_failed';
      return json(status, { error });
    }
  };
}
