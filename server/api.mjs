// The game's server side, written against web standards only (Request,
// Response, fetch, Web Crypto), so the same code runs under Node
// (server/index.mjs) and on Cloudflare Workers (worker/index.mjs).
//
// Two jobs.
//
// Accounts. A person signs up with an email and a password, and has games. A
// game is one Cabane workspace, one level file and one Cabane token, with a
// name, and it keeps where the person last stood. The token is sealed before it
// is stored (server/crypto.mjs) and never goes back to a browser: only its last
// four characters do. A session is an HttpOnly, Secure, SameSite=Strict cookie.
//
// The door to Cabane. A browser on another origin can't call Cabane's API (its
// CORS preflight is refused), so the client sends its reads here, for one of
// its games, and this forwards them to that game's workspace with that game's
// token. It keeps no workspace content and logs no header.
//
//   GET    /api/config                      which Cabane, and whether accounts are on
//   GET    /api/me                          who is signed in, or { user: null }
//   POST   /api/signup  { email, password } password: the key the browser derived (src/account/password.ts)
//   POST   /api/signin  { email, password }
//   POST   /api/signout
//   POST   /api/lookup  { token }           the workspaces a token reaches; nothing kept
//   POST   /api/level-check { path, gameId } or { path, token, workspaceId }
//                                           whether a level file is there, before a game is saved; nothing kept
//   GET    /api/games                       the person's games, each with its saved state
//   POST   /api/games   { name, workspaceId, levelPath, token }
//   PATCH  /api/games/:id { name?, levelPath?, token? }
//   DELETE /api/games/:id
//   GET    /api/games/:id/state
//   PUT    /api/games/:id/state { room, roomName, x, z, yaw, pitch, pixels }
//   GET    /api/games/:id/memory            what the game remembers for its player: { memory: { key: value } }
//   PUT    /api/games/:id/memory { key, value }        remember one thing; a null value forgets it
//   POST   /api/games/:id/ops/query|describe|mutate    forwarded to Cabane
//   GET    /api/games/:id/image?path=                  an image's bytes

import { worldRoute } from './world/routes.mjs';
import { starter } from './world/store.mjs';
import { DERIVED_KEY, NOBODY, hashPassword, open, randomId, seal, sha256, tokenKey, verifyPassword } from './crypto.mjs';

export const DEFAULT_CABANE_URL = 'https://app.cabane.ai';
export const DEFAULT_LEVEL = '/game/world.json';

/**
 * The writes the game makes, and no others: a file edited in place (a line of
 * results added, a `- [ ]` line ticked, a day's page added to), a file created
 * when it isn't there yet, and a task closed by a tick.
 */
const WRITES = new Set(['files.edit', 'files.write', 'tasks.close']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GAME_ID = /^[A-Za-z0-9_-]{22}$/;
const EMAIL = /^[^\s@]+@[^\s@]+$/;
const PIXELS = new Set(['chunky', 'retro', 'sharp', 'smooth']);
const MAX_BODY = 256 * 1024;
const MAX_SMALL_BODY = 8 * 1024;
const MAX_IMAGE = 30 * 1024 * 1024;
const MAX_GAMES = 20;
/** What a game may remember: so many keys, each a short name and a small JSON value. */
const MAX_MEMORY_KEYS = 1000;
const MAX_MEMORY_KEY = 200;
const MAX_MEMORY_VALUE = 2000;

const DAY = 86_400_000;
const SESSION_MS = 30 * DAY;
/** Attempts allowed per window, counted in the store so they hold across Worker instances. */
const LIMITS = {
  signinByAddress: { max: 20, ms: 15 * 60_000 },
  signinByEmail: { max: 10, ms: 15 * 60_000 },
  signupByAddress: { max: 5, ms: 60 * 60_000 },
  tokenChecks: { max: 30, ms: 60 * 60_000 },
};

export function bare(token) {
  return String(token ?? '')
    .replace(/^Bearer\s+/i, '')
    .trim();
}

function fail(status, message, extra = {}) {
  return Object.assign(new Error(message), { status, ...extra });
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

/** The request's body as text, refused once it passes `max`. */
async function readBody(request, max = MAX_BODY) {
  if (Number(request.headers.get('content-length') ?? 0) > max) throw fail(413, 'body_too_large');
  if (!request.body) return '';
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw fail(413, 'body_too_large');
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

async function readJson(request, max = MAX_SMALL_BODY) {
  const text = await readBody(request, max);
  try {
    const value = JSON.parse(text || '{}');
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch {
    /* refused below */
  }
  throw fail(400, 'invalid_json');
}

function cookieValue(request, name) {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return '';
}

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function levelPath(v) {
  const p = text(v, 300) || DEFAULT_LEVEL;
  if (!p.startsWith('/') || /[\u0000-\u001f]/.test(p)) throw fail(400, 'invalid_level_path');
  return p;
}

/** A saved state as the game sends it, kept to the fields it has, each checked. */
function cleanState(body) {
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e5 ? Math.round(v * 1000) / 1000 : 0);
  const room = text(body.room, 200);
  if (!room) throw fail(400, 'invalid_state');
  const roomName = text(body.roomName, 120);
  const state = { v: 1, room, ...(roomName ? { roomName } : {}), x: num(body.x), z: num(body.z), yaw: num(body.yaw), pitch: num(body.pitch) };
  if (PIXELS.has(body.pixels)) state.pixels = body.pixels;
  return state;
}

function gameOut(row) {
  let state = null;
  try {
    state = row.state ? JSON.parse(row.state) : null;
  } catch {
    /* a broken row reads as no state */
  }
  return {
    id: row.id,
    name: row.name,
    workspace: { id: row.workspace_id, name: row.workspace_name, url: row.workspace_url ?? undefined },
    levelPath: row.level_path,
    tokenHint: row.token_hint,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    state,
    savedAt: row.saved_at ?? null,
  };
}

/**
 * The handler for everything under /api/. Call it as `api(request, { address })`,
 * where `address` is the client's IP, for counting attempts.
 *
 *   cabaneUrl      the Cabane to talk to
 *   store          accounts and games (server/store.mjs); without one, only /api/config answers
 *   tokenSecret    the key Cabane tokens are sealed with: 32 random bytes, base64
 *   secureCookies  false only for a server on loopback over plain http
 *   fetch          the fetch to call Cabane with (tests pass their own)
 *   log            where a failure is noted; it never receives a header, a body or a token
 *   now            the clock (tests pass their own)
 */
export function createApi({ cabaneUrl = DEFAULT_CABANE_URL, store = null, tokenSecret = '', secureCookies = true, fetch: fetchImpl, log = console.error, now = Date.now } = {}) {
  const CABANE_URL = String(cabaneUrl || DEFAULT_CABANE_URL).replace(/\/+$/, '');
  const call = fetchImpl ?? ((...args) => fetch(...args));
  const COOKIE = secureCookies ? '__Host-session' : 'session';
  let key = null;
  const sealKey = async () => (key ??= await tokenKey(tokenSecret));
  const accounts = Boolean(store && tokenSecret);

  async function cabane(path, token, init = {}) {
    try {
      return await call(`${CABANE_URL}${path}`, {
        ...init,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(30_000),
      });
    } catch (e) {
      throw fail(e?.name === 'TimeoutError' ? 504 : 502, `Cabane didn't answer: ${e?.message ?? e}`);
    }
  }

  /** Call one tool on Cabane's MCP server. It answers a single call with no session. */
  async function mcpTool(token, name, args) {
    const res = await cabane('/api/mcp', token, {
      method: 'POST',
      headers: { Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
    });
    if (res.status === 401 || res.status === 403) throw fail(400, 'token_refused');
    if (!res.ok) throw fail(502, `Cabane answered ${res.status}`);
    const body = await res.text();
    // The answer is JSON, or one JSON message inside an event stream.
    const payload = (res.headers.get('content-type') ?? '').includes('text/event-stream')
      ? body
          .split('\n')
          .filter((l) => l.startsWith('data:'))
          .map((l) => l.slice(5).trim())
          .join('')
      : body;
    const message = JSON.parse(payload);
    if (message.error) throw fail(502, message.error.message ?? 'mcp_error');
    const result = message.result ?? {};
    if (result.isError) {
      const said = result.content?.find((c) => c.type === 'text')?.text ?? 'tool_error';
      throw fail(502, said.slice(0, 200));
    }
    if (result.structuredContent) return result.structuredContent;
    const said = result.content?.find((c) => c.type === 'text')?.text;
    return said ? JSON.parse(said) : {};
  }

  async function workspacesFor(token) {
    const listed = await mcpTool(token, 'list_workspaces', {});
    return (listed.workspaces ?? []).map((w) => ({ id: w.id, name: w.name, url: w.url }));
  }

  /** Counts an attempt; refuses once the window's allowance is spent. */
  async function limit(name, who) {
    const { max, ms } = LIMITS[name];
    const count = await store.attempt(`${name}:${who}`, ms, now());
    if (count > max) throw fail(429, 'too_many_attempts', { retryAfter: Math.ceil(ms / 1000) });
  }

  function sessionCookie(value, maxAgeSeconds) {
    return [`${COOKIE}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Strict', `Max-Age=${maxAgeSeconds}`, secureCookies ? 'Secure' : ''].filter(Boolean).join('; ');
  }

  async function startSession(userId) {
    const secret = randomId(32);
    const t = now();
    await store.createSession({ id: await sha256(secret), userId, now: t, expiresAt: t + SESSION_MS });
    return sessionCookie(secret, SESSION_MS / 1000);
  }

  /** The signed-in user, or null. A session past half its life is extended. */
  async function signedIn(request) {
    const secret = cookieValue(request, COOKIE);
    if (!secret || secret.length > 100) return null;
    const id = await sha256(secret);
    const t = now();
    const user = await store.sessionUser(id, t);
    if (!user) return null;
    if (user.expiresAt - t < SESSION_MS / 2) await store.extendSession(id, t + SESSION_MS);
    return { id: user.id, email: user.email, session: id };
  }

  /**
   * A write that isn't JSON, or that comes from another site, is refused. With
   * a SameSite=Strict cookie this is belt and braces against a forged request.
   */
  function sameSiteWrite(request, url) {
    if (request.method === 'GET' || request.method === 'HEAD') return true;
    if (!(request.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) return false;
    const site = request.headers.get('sec-fetch-site');
    if (site && site !== 'same-origin') return false;
    const origin = request.headers.get('origin');
    if (origin) {
      try {
        if (new URL(origin).host !== (request.headers.get('host') ?? url.host)) return false;
      } catch {
        return false;
      }
    }
    return true;
  }

  async function credentials(request) {
    const body = await readJson(request);
    const email = text(body.email, 200).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    if (!EMAIL.test(email)) throw fail(400, 'invalid_email');
    if (!DERIVED_KEY.test(password)) throw fail(400, 'invalid_password');
    return { email, password };
  }

  /** The game's sealed token, opened. */
  async function gameToken(game) {
    try {
      return await open(await sealKey(), game.token, game.id);
    } catch {
      throw fail(409, 'token_unreadable');
    }
  }

  async function route(request, url, address) {
    const parts = url.pathname.split('/').filter(Boolean); // ['api', ...]
    const method = request.method;

    if (method === 'GET' && url.pathname === '/api/config') return json(200, { cabaneUrl: CABANE_URL, accounts });
    if (!accounts) return json(503, { error: 'accounts_unavailable' });
    if (url.pathname === '/mcp' || /^\/api\/worlds(?:\/|$)/.test(url.pathname)) {
      return worldRoute(request, url, store.db, { signedIn, json, readJson, readBody, now: now() });
    }
    if (!sameSiteWrite(request, url)) return json(403, { error: 'cross_site_refused' });

    if (method === 'POST' && url.pathname === '/api/signup') {
      await limit('signupByAddress', address);
      const { email, password } = await credentials(request);
      const id = randomId();
      if (!(await store.createUser({ id, email, password: await hashPassword(password), now: now() }, starter(id, 'My world', now()).batch))) return json(409, { error: 'email_taken' });
      return json(201, { user: { email } }, { 'Set-Cookie': await startSession(id) });
    }

    if (method === 'POST' && url.pathname === '/api/signin') {
      await limit('signinByAddress', address);
      const { email, password } = await credentials(request);
      await limit('signinByEmail', await sha256(email));
      const user = await store.userByEmail(email);
      // Same work, same answer, whether the email is unknown or the password wrong.
      const ok = await verifyPassword(password, user?.password ?? NOBODY);
      if (!user || !ok) return json(401, { error: 'wrong_email_or_password' });
      if (Math.random() < 0.1) await store.sweep(now());
      return json(200, { user: { email: user.email } }, { 'Set-Cookie': await startSession(user.id) });
    }

    const user = await signedIn(request);

    if (method === 'GET' && url.pathname === '/api/me') return json(200, { user: user ? { email: user.email } : null });

    if (method === 'POST' && url.pathname === '/api/signout') {
      if (user) await store.deleteSession(user.session);
      return json(200, { user: null }, { 'Set-Cookie': sessionCookie('', 0) });
    }

    if (!user) return json(401, { error: 'signed_out' });

    if (method === 'POST' && url.pathname === '/api/lookup') {
      await limit('tokenChecks', user.id);
      const token = bare((await readJson(request)).token).slice(0, 512);
      if (!token) return json(400, { error: 'token_missing' });
      return json(200, { workspaces: await workspacesFor(token) });
    }

    if (method === 'POST' && url.pathname === '/api/level-check') {
      const body = await readJson(request);
      const path = levelPath(body.path);
      let token, workspaceId;
      if (body.gameId !== undefined) {
        // An existing game's settings: its own token and workspace.
        const id = text(body.gameId, 64);
        const game = GAME_ID.test(id) ? await store.gameWithToken(user.id, id) : null;
        if (!game) return json(404, { error: 'not_found' });
        token = await gameToken(game);
        workspaceId = game.workspace_id;
      } else {
        // A game being made: the token typed into the form, which is not kept.
        token = bare(body.token).slice(0, 512);
        workspaceId = text(body.workspaceId, 64);
        if (!token) return json(400, { error: 'token_missing' });
        if (!UUID.test(workspaceId)) return json(400, { error: 'invalid_workspace' });
        await limit('tokenChecks', user.id);
      }
      const asked = await cabane(`/api/workspaces/${workspaceId}/ops/query`, token, { method: 'POST', body: JSON.stringify({ op: 'files.read', args: { path, maxBytes: 23552 } }) });
      if (asked.status === 401 || asked.status === 403) return json(400, { error: 'token_refused' });
      const answer = await asked.json().catch(() => null);
      if (answer?.ok === false && answer.error?.kind === 'not_found') return json(200, { path, found: false, level: false });
      if (!asked.ok || !answer?.ok) return json(502, { error: 'upstream_failed' });
      // Whether it is a level, when the whole file came back: an object, as the game reads it. A longer file is taken on trust.
      let level = null;
      if (!answer.result?.more) {
        try {
          const v = JSON.parse(String(answer.result?.content ?? ''));
          level = Boolean(v) && typeof v === 'object' && !Array.isArray(v);
        } catch {
          level = false;
        }
      }
      return json(200, { path, found: true, level });
    }

    if (parts[1] !== 'games') return json(404, { error: 'not_found' });

    if (parts.length === 2 && method === 'GET') {
      return json(200, { games: (await store.listGames(user.id)).map(gameOut) });
    }

    if (parts.length === 2 && method === 'POST') {
      const body = await readJson(request);
      const token = bare(body.token).slice(0, 512);
      const workspaceId = text(body.workspaceId, 64);
      if (!token) return json(400, { error: 'token_missing' });
      if (!UUID.test(workspaceId)) return json(400, { error: 'invalid_workspace' });
      const path = levelPath(body.levelPath);
      if ((await store.countGames(user.id)) >= MAX_GAMES) return json(409, { error: 'too_many_games' });
      await limit('tokenChecks', user.id);
      const workspace = (await workspacesFor(token)).find((w) => w.id === workspaceId);
      if (!workspace) return json(400, { error: 'workspace_not_reached' });
      const id = randomId();
      const game = {
        id,
        name: text(body.name, 80) || workspace.name,
        workspaceId,
        workspaceName: workspace.name,
        workspaceUrl: workspace.url,
        levelPath: path,
        token: await seal(await sealKey(), token, id),
        tokenHint: token.slice(-4),
      };
      await store.createGame(user.id, game, now());
      return json(201, { game: gameOut(await store.getGame(user.id, id)) });
    }

    const gameId = parts[2];
    if (!GAME_ID.test(gameId ?? '')) return json(404, { error: 'not_found' });

    if (parts.length === 3 && method === 'PATCH') {
      const body = await readJson(request);
      const game = await store.getGame(user.id, gameId);
      if (!game) return json(404, { error: 'not_found' });
      const patch = {};
      if (body.name !== undefined) patch.name = text(body.name, 80) || game.name;
      if (body.levelPath !== undefined) patch.levelPath = levelPath(body.levelPath);
      if (body.token !== undefined) {
        const token = bare(body.token).slice(0, 512);
        if (!token) return json(400, { error: 'token_missing' });
        await limit('tokenChecks', user.id);
        // A new token must still reach this game's workspace.
        const workspace = (await workspacesFor(token)).find((w) => w.id === game.workspace_id);
        if (!workspace) return json(400, { error: 'workspace_not_reached' });
        Object.assign(patch, { token: await seal(await sealKey(), token, gameId), tokenHint: token.slice(-4), workspaceName: workspace.name, workspaceUrl: workspace.url });
      }
      await store.updateGame(user.id, gameId, patch, now());
      return json(200, { game: gameOut(await store.getGame(user.id, gameId)) });
    }

    if (parts.length === 3 && method === 'DELETE') {
      return (await store.deleteGame(user.id, gameId)) ? json(200, { deleted: gameId }) : json(404, { error: 'not_found' });
    }

    if (parts.length === 4 && parts[3] === 'state') {
      if (method === 'GET') {
        if (!(await store.getGame(user.id, gameId))) return json(404, { error: 'not_found' });
        const row = await store.getState(user.id, gameId);
        return json(200, { state: row ? JSON.parse(row.state) : null, savedAt: row?.saved_at ?? null });
      }
      if (method === 'PUT') {
        const state = cleanState(await readJson(request, 2048));
        return (await store.putState(user.id, gameId, JSON.stringify(state), now())) ? json(200, { state }) : json(404, { error: 'not_found' });
      }
    }

    if (parts.length === 4 && parts[3] === 'memory') {
      if (!(await store.getGame(user.id, gameId))) return json(404, { error: 'not_found' });
      if (method === 'GET') {
        const memory = {};
        for (const row of await store.listMemory(user.id, gameId)) {
          try {
            memory[row.key] = JSON.parse(row.value);
          } catch {
            /* a broken row is forgotten */
          }
        }
        return json(200, { memory });
      }
      if (method === 'PUT') {
        const body = await readJson(request, MAX_SMALL_BODY);
        const key = typeof body.key === 'string' ? body.key.trim() : '';
        if (!key || key.length > MAX_MEMORY_KEY || /[\u0000-\u001f]/.test(key)) return json(400, { error: 'invalid_key' });
        if (body.value === null || body.value === undefined) {
          await store.deleteMemory(user.id, gameId, key);
          return json(200, { key, value: null });
        }
        const value = JSON.stringify(body.value);
        if (value.length > MAX_MEMORY_VALUE) return json(413, { error: 'value_too_large' });
        if (!(await store.hasMemory(user.id, gameId, key)) && (await store.countMemory(user.id, gameId)) >= MAX_MEMORY_KEYS) return json(409, { error: 'memory_full' });
        await store.putMemory(user.id, gameId, key, value, now());
        return json(200, { key, value: body.value });
      }
    }

    if (parts.length === 5 && parts[3] === 'ops' && method === 'POST') {
      const verb = parts[4];
      if (!['query', 'describe', 'mutate'].includes(verb)) return json(404, { error: 'not_found' });
      const game = await store.gameWithToken(user.id, gameId);
      if (!game) return json(404, { error: 'not_found' });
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
      const upstream = await cabane(`/api/workspaces/${game.workspace_id}/ops/${verb}`, await gameToken(game), { method: 'POST', body });
      if (upstream.status === 401 || upstream.status === 403) return json(403, { error: 'token_refused' });
      return json(upstream.status, await upstream.text());
    }

    if (parts.length === 4 && parts[3] === 'image' && method === 'GET') {
      const game = await store.gameWithToken(user.id, gameId);
      if (!game) return json(404, { error: 'not_found' });
      const path = url.searchParams.get('path') ?? '';
      if (!path.startsWith('/')) return json(400, { error: 'bad_request' });
      // `files.download` gives a short-lived signed address for the bytes, which
      // are fetched here and passed on: the browser never sees that address.
      const asked = await cabane(`/api/workspaces/${game.workspace_id}/ops/query`, await gameToken(game), { method: 'POST', body: JSON.stringify({ op: 'files.download', args: { path } }) });
      if (asked.status === 401 || asked.status === 403) return json(403, { error: 'token_refused' });
      const answer = await asked.json().catch(() => null);
      if (!asked.ok || !answer?.ok) return json(answer?.error?.kind === 'not_found' ? 404 : 502, { error: answer?.error?.kind === 'not_found' ? 'not_found' : 'upstream_failed' });
      const file = answer.result ?? {};
      if (!file.downloadUrl || !String(file.mime ?? '').startsWith('image/')) return json(415, { error: 'not_an_image' });
      if (Number(file.size) > MAX_IMAGE) return json(413, { error: 'image_too_large' });
      let bytes;
      try {
        bytes = await call(file.downloadUrl, { signal: AbortSignal.timeout(60_000) });
      } catch {
        return json(502, { error: 'image_fetch_failed' });
      }
      if (!bytes.ok) return json(502, { error: 'image_fetch_failed' });
      // Passed through as a stream: the image is never held whole in memory.
      return new Response(bytes.body, {
        status: 200,
        headers: {
          'Content-Type': file.mime,
          'Cache-Control': 'private, max-age=600',
          'X-Content-Type-Options': 'nosniff',
          // An SVG is an image that can carry script. Opened as a page on this
          // origin it would act as the signed-in person, so it's given no rights.
          // As a picture in the game it draws the same.
          'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        },
      });
    }

    return json(404, { error: 'not_found' });
  }

  return async function handleApi(request, { address = 'unknown' } = {}) {
    const url = new URL(request.url);
    try {
      return await route(request, url, address);
    } catch (e) {
      const status = Number.isInteger(e?.status) ? e.status : 500;
      // The message can quote Cabane or the store, never a token: nothing here logs a header or a body.
      if (status >= 500) log(`${request.method} ${url.pathname} -> ${status}: ${e?.message ?? e}`);
      const known = status < 500 ? e.message : status === 504 ? 'upstream_timeout' : status === 500 ? 'server_error' : 'upstream_failed';
      return json(status, { error: known }, e?.retryAfter ? { 'Retry-After': String(e.retryAfter) } : {});
    }
  };
}
