import { afterEach, describe, expect, it } from 'vitest';
import { createApi } from './api.mjs';
import { randomId } from './crypto.mjs';
import { openSqlite } from './sqlite.mjs';
import { createStore } from './store.mjs';

const WS = '11111111-2222-3333-4444-555555555555';
const OTHER_WS = '99999999-2222-3333-4444-555555555555';
const TOKEN = 'cabane_pat_secret_value_1234';
/** What the browser sends for a password: a key it derived, 32 bytes in base64url. */
const PASS = 'p'.repeat(43);
const KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));

/** A stand-in Cabane: records what it was asked, answers the few calls the game makes. */
function fakeCabane() {
  const calls = [];
  const mcp = (result) => new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result }), { headers: { 'content-type': 'application/json' } });
  const fetch = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ url: String(url), auth: init.headers?.Authorization, body });
    if (init.headers?.Authorization === 'Bearer wrong') return new Response('{}', { status: 401 });
    if (String(url).endsWith('/api/mcp')) {
      const { name } = body.params;
      if (name === 'list_workspaces') {
        return mcp({ structuredContent: { user: { name: 'Sam', email: 'sam@example.com' }, workspaces: [{ id: WS, name: 'Home', slug: 'home', url: 'https://c.example/home', role: 'owner' }] } });
      }
    }
    if (String(url).includes('/ops/query') && body?.op === 'files.download') {
      const { path } = body.args;
      if (path === '/gone.png') return new Response(JSON.stringify({ ok: false, error: { kind: 'not_found', code: 'not_found', message: 'no file' } }));
      return new Response(JSON.stringify({ ok: true, result: { path, mime: path.endsWith('.md') ? 'text/markdown' : 'image/png', size: 4, sha256: 'x', downloadUrl: 'https://storage.example/signed' } }));
    }
    if (String(url).includes('/ops/query') && body?.op === 'files.read') {
      const { path } = body.args;
      const files = { '/level.json': '{"rooms":[],"hall":[]}', '/notes.md': '# not a level' };
      if (!(path in files)) return new Response(JSON.stringify({ ok: false, error: { kind: 'not_found', code: 'not_found', message: `no file at ${path}` } }));
      return new Response(JSON.stringify({ ok: true, result: { path, content: files[path], sha256: 'x', more: null } }));
    }
    if (String(url) === 'https://storage.example/signed') return new Response(new Uint8Array([1, 2, 3, 4]));
    if (String(url).includes('/ops/')) return new Response(JSON.stringify({ ok: true, echoed: body }), { status: 200 });
    return new Response('{}', { status: 404 });
  };
  return { calls, fetch };
}

const opened = [];
afterEach(() => {
  while (opened.length) opened.pop().close();
});

async function setup(options = {}) {
  const upstream = fakeCabane();
  const db = options.db ?? (await openSqlite(':memory:'));
  opened.push(db);
  const logs = [];
  const api = createApi({ cabaneUrl: 'https://c.example/', store: createStore(db), tokenSecret: KEY, fetch: upstream.fetch, log: (m) => logs.push(m), ...options });
  const ask = (path, init = {}, address = '10.0.0.1') => {
    const headers = new Headers(init.headers);
    if (init.body !== undefined && !headers.has('content-type')) headers.set('content-type', 'application/json');
    return api(new Request(`https://game.example${path}`, { ...init, headers }), { address });
  };
  const send = (method, path, body, cookie, extra = {}) => ask(path, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { ...(cookie ? { cookie } : {}), ...extra } });
  /** Sign up, and return the cookie to send back. */
  const signUp = async (email = 'sam@example.com', address = '10.0.0.1') => {
    const res = await ask('/api/signup', { method: 'POST', body: JSON.stringify({ email, password: PASS }) }, address);
    expect(res.status).toBe(201);
    return res.headers.get('set-cookie').split(';')[0];
  };
  const newGame = async (cookie, body = {}) => {
    const res = await send('POST', '/api/games', { name: 'Home game', workspaceId: WS, levelPath: '/level.json', token: TOKEN, ...body }, cookie);
    return { res, game: (await res.json()).game };
  };
  return { ...upstream, db, logs, ask, send, signUp, newGame };
}

describe('accounts', () => {
  it('says which Cabane it talks to and that accounts are on, and never calls Cabane for it', async () => {
    const { ask, calls } = await setup();
    const res = await ask('/api/config');
    expect(await res.json()).toEqual({ cabaneUrl: 'https://c.example', accounts: true });
    expect(calls).toHaveLength(0);
  });

  it('answers only /api/config without a store or a key', async () => {
    const { ask } = await setup({ tokenSecret: '' });
    expect((await (await ask('/api/config')).json()).accounts).toBe(false);
    expect((await ask('/api/me')).status).toBe(503);
  });

  it('signs up into a session cookie that is HttpOnly, Secure and SameSite=Strict', async () => {
    const { ask } = await setup();
    const res = await ask('/api/signup', { method: 'POST', body: JSON.stringify({ email: ' Sam@Example.com ', password: PASS }) });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ user: { email: 'sam@example.com' } });
    const cookie = res.headers.get('set-cookie');
    expect(cookie).toMatch(/^__Host-session=[A-Za-z0-9_-]{43}; /);
    for (const part of ['Path=/', 'HttpOnly', 'Secure', 'SameSite=Strict']) expect(cookie).toContain(part);
    const me = await ask('/api/me', { headers: { cookie: cookie.split(';')[0] } });
    expect(await me.json()).toEqual({ user: { email: 'sam@example.com' } });
  });

  it('keeps no password and no session secret as sent', async () => {
    const { db, signUp } = await setup();
    const cookie = await signUp();
    const user = await db.first('SELECT password FROM users');
    expect(user.password).toMatch(/^pbkdf2-sha256\$5000\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}$/);
    expect(user.password).not.toContain(PASS);
    const session = await db.first('SELECT id FROM sessions');
    expect(cookie).not.toContain(session.id);
  });

  it('accepts only a derived key as the password, never a password as typed', async () => {
    const { ask } = await setup();
    const res = await ask('/api/signup', { method: 'POST', body: JSON.stringify({ email: 'sam@example.com', password: 'hunter2' }) });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('invalid_password');
  });

  it('refuses an email already taken', async () => {
    const { ask, signUp } = await setup();
    await signUp();
    const again = await ask('/api/signup', { method: 'POST', body: JSON.stringify({ email: 'SAM@example.com', password: PASS }) });
    expect(again.status).toBe(409);
  });

  it('signs in with the right password, and answers a wrong one and an unknown email alike', async () => {
    const { ask, signUp } = await setup();
    await signUp();
    const ok = await ask('/api/signin', { method: 'POST', body: JSON.stringify({ email: 'sam@example.com', password: PASS }) });
    expect(ok.status).toBe(200);
    expect(ok.headers.get('set-cookie')).toContain('HttpOnly');
    const wrong = await ask('/api/signin', { method: 'POST', body: JSON.stringify({ email: 'sam@example.com', password: 'q'.repeat(43) }) });
    const nobody = await ask('/api/signin', { method: 'POST', body: JSON.stringify({ email: 'nobody@example.com', password: PASS }) });
    expect([wrong.status, nobody.status]).toEqual([401, 401]);
    expect(await wrong.json()).toEqual(await nobody.json());
    expect(wrong.headers.get('set-cookie')).toBeNull();
  });

  it('signs out: the session stops working and the cookie is cleared', async () => {
    const { ask, send, signUp } = await setup();
    const cookie = await signUp();
    const out = await send('POST', '/api/signout', {}, cookie);
    expect(out.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(await (await ask('/api/me', { headers: { cookie } })).json()).toEqual({ user: null });
    expect((await ask('/api/games', { headers: { cookie } })).status).toBe(401);
  });

  it('ends a session after 30 days', async () => {
    let t = Date.UTC(2026, 11, 10);
    const { ask, signUp } = await setup({ now: () => t });
    const cookie = await signUp();
    t += 31 * 86_400_000;
    expect(await (await ask('/api/me', { headers: { cookie } })).json()).toEqual({ user: null });
  });

  it('limits sign-in attempts per email, and sign-ups per address', async () => {
    const { ask, signUp } = await setup();
    await signUp();
    const statuses = [];
    for (let i = 0; i < 11; i++) {
      // From a new address each time: the email's own count is what stops it.
      const res = await ask('/api/signin', { method: 'POST', body: JSON.stringify({ email: 'sam@example.com', password: 'q'.repeat(43) }) }, `10.1.0.${i}`);
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses[10]).toBe(429);
    const blocked = await ask('/api/signin', { method: 'POST', body: JSON.stringify({ email: 'sam@example.com', password: PASS }) }, '10.2.0.1');
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('retry-after')).toBe('900');

    for (let i = 0; i < 5; i++) await signUp(`p${i}@example.com`, '10.9.9.9');
    const sixth = await ask('/api/signup', { method: 'POST', body: JSON.stringify({ email: 'p9@example.com', password: PASS }) }, '10.9.9.9');
    expect(sixth.status).toBe(429);
  });

  it('refuses a write from another site, or one that is not JSON', async () => {
    const { ask, send, signUp } = await setup();
    const cookie = await signUp();
    expect((await send('POST', '/api/signout', {}, cookie, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await send('POST', '/api/signout', {}, cookie, { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
    const form = await ask('/api/signout', { method: 'POST', body: 'a=b', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' } });
    expect(form.status).toBe(403);
    expect((await send('POST', '/api/signout', {}, cookie, { origin: 'https://game.example' })).status).toBe(200);
  });
});

describe('games and their tokens', () => {
  it('needs a session for anything about games', async () => {
    const { ask, calls } = await setup();
    expect((await ask('/api/games')).status).toBe(401);
    expect((await ask('/api/lookup', { method: 'POST', body: JSON.stringify({ token: TOKEN }) })).status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it('looks up the workspaces a token reaches, and keeps nothing', async () => {
    const { db, send, signUp, calls } = await setup();
    const cookie = await signUp();
    const res = await send('POST', '/api/lookup', { token: TOKEN }, cookie);
    expect(await res.json()).toEqual({ workspaces: [{ id: WS, name: 'Home', url: 'https://c.example/home' }] });
    expect(calls[0]).toMatchObject({ url: 'https://c.example/api/mcp', auth: `Bearer ${TOKEN}` });
    expect(await db.first('SELECT COUNT(*) AS n FROM games')).toEqual({ n: 0 });
  });

  it('creates a game only for a workspace the token reaches', async () => {
    const { signUp, newGame } = await setup();
    const cookie = await signUp();
    expect((await newGame(cookie, { workspaceId: OTHER_WS })).res.status).toBe(400);
    expect((await newGame(cookie, { token: 'wrong' })).res.status).toBe(400);
    const { res, game } = await newGame(cookie);
    expect(res.status).toBe(201);
    expect(game).toMatchObject({ name: 'Home game', workspace: { id: WS, name: 'Home' }, levelPath: '/level.json', tokenHint: '1234', state: null });
  });

  it('stores the token sealed, and never sends it back', async () => {
    const { ask, db, signUp, newGame } = await setup();
    const cookie = await signUp();
    const created = JSON.stringify((await newGame(cookie)).game);
    const listed = await (await ask('/api/games', { headers: { cookie } })).text();
    for (const body of [created, listed]) {
      expect(body).not.toContain(TOKEN);
      expect(body).not.toContain('token":');
    }
    const row = await db.first('SELECT token, token_hint FROM games');
    expect(row.token).toMatch(/^v1\./);
    expect(row.token).not.toContain(TOKEN);
    expect(row.token_hint).toBe('1234');
  });

  it('adds the game’s own token to each request it forwards, to the game’s workspace', async () => {
    const { send, signUp, newGame, calls } = await setup();
    const cookie = await signUp();
    const { game } = await newGame(cookie);
    calls.length = 0;
    const res = await send('POST', `/api/games/${game.id}/ops/query`, { op: 'rooms.list', args: {} }, cookie);
    expect((await res.json()).echoed).toEqual({ op: 'rooms.list', args: {} });
    expect(calls[0]).toMatchObject({ url: `https://c.example/api/workspaces/${WS}/ops/query`, auth: `Bearer ${TOKEN}` });
  });

  it('forwards only the writes the game makes', async () => {
    const { send, signUp, newGame, calls } = await setup();
    const cookie = await signUp();
    const { game } = await newGame(cookie);
    calls.length = 0;
    const refused = await send('POST', `/api/games/${game.id}/ops/mutate`, { op: 'files.delete', args: { path: '/a' } }, cookie);
    expect((await refused.json()).error.code).toBe('not_a_game_write');
    expect(calls).toHaveLength(0);
    const allowed = await send('POST', `/api/games/${game.id}/ops/mutate`, { op: 'files.edit', args: {} }, cookie);
    expect((await allowed.json()).ok).toBe(true);
    // Three writes, and no others: a file edited, a file made, a task closed by a tick.
    for (const op of ['files.write', 'tasks.close']) expect((await (await send('POST', `/api/games/${game.id}/ops/mutate`, { op, args: {} }, cookie)).json()).ok).toBe(true);
    for (const op of ['tasks.delete', 'tasks.update', 'tasks.create', 'files.move', 'conversations.post']) {
      expect((await (await send('POST', `/api/games/${game.id}/ops/mutate`, { op, args: {} }, cookie)).json()).error.code).toBe('not_a_game_write');
    }
  });

  it('passes an image’s bytes through, asking with the game’s token and fetching the signed address with none', async () => {
    const { ask, signUp, newGame, calls } = await setup();
    const cookie = await signUp();
    const { game } = await newGame(cookie);
    calls.length = 0;
    const res = await ask(`/api/games/${game.id}/image?path=${encodeURIComponent('/art/a.png')}`, { headers: { cookie } });
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(res.headers.get('content-security-policy')).toContain('sandbox');
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([1, 2, 3, 4]);
    expect(calls[0]).toMatchObject({ auth: `Bearer ${TOKEN}`, body: { op: 'files.download', args: { path: '/art/a.png' } } });
    expect(calls[1]).toMatchObject({ url: 'https://storage.example/signed', auth: undefined });
    expect((await ask(`/api/games/${game.id}/image?path=/notes.md`, { headers: { cookie } })).status).toBe(415);
    expect((await ask(`/api/games/${game.id}/image?path=/gone.png`, { headers: { cookie } })).status).toBe(404);
  });

  it('replaces a token only with one that still reaches the workspace', async () => {
    const { db, send, signUp, newGame, calls } = await setup();
    const cookie = await signUp();
    const { game } = await newGame(cookie);
    expect((await send('PATCH', `/api/games/${game.id}`, { token: 'wrong' }, cookie)).status).toBe(400);
    const res = await send('PATCH', `/api/games/${game.id}`, { token: 'new_token_5678', name: 'Renamed', levelPath: '/other.json' }, cookie);
    expect((await res.json()).game).toMatchObject({ name: 'Renamed', levelPath: '/other.json', tokenHint: '5678' });
    expect((await db.first('SELECT token FROM games')).token).not.toContain('new_token');
    calls.length = 0;
    await send('POST', `/api/games/${game.id}/ops/query`, { op: 'rooms.list' }, cookie);
    expect(calls[0].auth).toBe('Bearer new_token_5678');
  });

  it('says when Cabane refuses a game’s token, and when the token can no longer be opened', async () => {
    const { db, send, signUp, newGame } = await setup();
    const cookie = await signUp();
    const { game } = await newGame(cookie);
    // Sealed under another key: as if the server's key had been changed.
    const otherKey = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
    const { seal, tokenKey } = await import('./crypto.mjs');
    await db.run('UPDATE games SET token = ?', [await seal(await tokenKey(otherKey), TOKEN, game.id)]);
    expect((await send('POST', `/api/games/${game.id}/ops/query`, { op: 'rooms.list' }, cookie)).status).toBe(409);
    await db.run('UPDATE games SET token = ?', [await seal(await tokenKey(KEY), 'wrong', game.id)]);
    const refused = await send('POST', `/api/games/${game.id}/ops/query`, { op: 'rooms.list' }, cookie);
    expect(refused.status).toBe(403);
    expect((await refused.json()).error).toBe('token_refused');
  });

  it('won’t open a token moved to another game’s row', async () => {
    const { db, send, signUp, newGame } = await setup();
    const cookie = await signUp();
    const a = (await newGame(cookie)).game;
    const b = (await newGame(cookie, { token: 'other_token_0000' })).game;
    const sealedA = (await db.first('SELECT token FROM games WHERE id = ?', [a.id])).token;
    await db.run('UPDATE games SET token = ? WHERE id = ?', [sealedA, b.id]);
    expect((await send('POST', `/api/games/${b.id}/ops/query`, { op: 'rooms.list' }, cookie)).status).toBe(409);
  });

  it('deletes a game and its state', async () => {
    const { ask, db, send, signUp, newGame } = await setup();
    const cookie = await signUp();
    const { game } = await newGame(cookie);
    await send('PUT', `/api/games/${game.id}/state`, { room: 'hall', x: 1, z: 2, yaw: 0, pitch: 0 }, cookie);
    expect((await send('DELETE', `/api/games/${game.id}`, undefined, cookie, { 'content-type': 'application/json' })).status).toBe(200);
    expect(await (await ask('/api/games', { headers: { cookie } })).json()).toEqual({ games: [] });
    expect(await db.first('SELECT COUNT(*) AS n FROM game_state')).toEqual({ n: 0 });
  });

  it('never logs a token', async () => {
    const { logs, send, signUp, newGame } = await setup({
      fetch: async (url, init = {}) => {
        if (String(url).endsWith('/api/mcp')) return fakeCabane().fetch(url, init);
        throw new Error('network down');
      },
    });
    const cookie = await signUp();
    const { game } = await newGame(cookie);
    expect((await send('POST', `/api/games/${game.id}/ops/query`, { op: 'rooms.list' }, cookie)).status).toBe(502);
    expect(logs.length).toBeGreaterThan(0);
    for (const line of logs) {
      expect(line).not.toContain(TOKEN);
      expect(line).not.toContain(cookie.split('=')[1]);
    }
  });
});

describe('checking a level path before saving', () => {
  it('says when nothing is at the path, for a game being made, with the token typed and nothing kept', async () => {
    const { send, signUp, calls, db } = await setup();
    const cookie = await signUp();
    const res = await send('POST', '/api/level-check', { path: '/game/world.json', token: TOKEN, workspaceId: WS }, cookie);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ path: '/game/world.json', found: false, level: false });
    const asked = calls.at(-1);
    expect(asked.url).toBe(`https://c.example/api/workspaces/${WS}/ops/query`);
    expect(asked.auth).toBe(`Bearer ${TOKEN}`);
    expect(asked.body).toMatchObject({ op: 'files.read', args: { path: '/game/world.json' } });
    expect(await db.first('SELECT COUNT(*) AS n FROM games')).toEqual({ n: 0 });
  });

  it('finds a level, and a file that holds none, for a saved game with its own token', async () => {
    const { send, signUp, newGame, calls } = await setup();
    const cookie = await signUp();
    const { game } = await newGame(cookie);
    const there = await send('POST', '/api/level-check', { path: '/level.json', gameId: game.id }, cookie);
    expect(await there.json()).toEqual({ path: '/level.json', found: true, level: true });
    expect(calls.at(-1).auth).toBe(`Bearer ${TOKEN}`);
    const other = await send('POST', '/api/level-check', { path: '/notes.md', gameId: game.id }, cookie);
    expect(await other.json()).toEqual({ path: '/notes.md', found: true, level: false });
  });

  it('still saves a game whose level isn’t there yet', async () => {
    const { send, signUp, newGame } = await setup();
    const cookie = await signUp();
    const { res, game } = await newGame(cookie, { levelPath: '/game/world.json' });
    expect(res.status).toBe(201);
    expect(game.levelPath).toBe('/game/world.json');
    const check = await send('POST', '/api/level-check', { path: '/game/world.json', gameId: game.id }, cookie);
    expect((await check.json()).found).toBe(false);
  });

  it('checks only for the signed-in person’s own games, and needs a session', async () => {
    const { send, signUp, newGame } = await setup();
    const sam = await signUp();
    const { game } = await newGame(sam);
    const kim = await signUp('kim@example.com', '10.0.0.2');
    expect((await send('POST', '/api/level-check', { path: '/level.json', gameId: game.id }, kim)).status).toBe(404);
    expect((await send('POST', '/api/level-check', { path: '/level.json', gameId: game.id })).status).toBe(401);
    expect((await send('POST', '/api/level-check', { path: 'level.json', gameId: game.id }, sam)).status).toBe(400);
  });
});

describe('ownership', () => {
  it('gives another person nothing of a game: not its details, state, reads, images, changes or deletion', async () => {
    const { ask, db, send, signUp, newGame, calls } = await setup();
    const sam = await signUp('sam@example.com');
    const eve = await signUp('eve@example.com');
    const { game } = await newGame(sam);
    await send('PUT', `/api/games/${game.id}/state`, { room: 'den', x: 1, z: 2, yaw: 0.5, pitch: 0 }, sam);
    calls.length = 0;

    expect(await (await ask('/api/games', { headers: { cookie: eve } })).json()).toEqual({ games: [] });
    expect((await ask(`/api/games/${game.id}/state`, { headers: { cookie: eve } })).status).toBe(404);
    expect((await send('PUT', `/api/games/${game.id}/state`, { room: 'hall', x: 0, z: 0, yaw: 0, pitch: 0 }, eve)).status).toBe(404);
    expect((await send('POST', `/api/games/${game.id}/ops/query`, { op: 'rooms.list' }, eve)).status).toBe(404);
    expect((await send('POST', `/api/games/${game.id}/ops/mutate`, { op: 'files.edit' }, eve)).status).toBe(404);
    expect((await ask(`/api/games/${game.id}/image?path=/a.png`, { headers: { cookie: eve } })).status).toBe(404);
    expect((await send('PATCH', `/api/games/${game.id}`, { name: 'mine now' }, eve)).status).toBe(404);
    expect((await send('PATCH', `/api/games/${game.id}`, { token: TOKEN }, eve)).status).toBe(404);
    expect((await send('DELETE', `/api/games/${game.id}`, undefined, eve, { 'content-type': 'application/json' })).status).toBe(404);
    expect(calls).toHaveLength(0);

    // Sam's game is as Sam left it.
    const [kept] = (await (await ask('/api/games', { headers: { cookie: sam } })).json()).games;
    expect(kept).toMatchObject({ id: game.id, name: 'Home game', state: { room: 'den', x: 1, z: 2 } });
    expect(await db.first('SELECT COUNT(*) AS n FROM games')).toEqual({ n: 1 });
  });

  it('answers a game id that doesn’t exist as it answers another person’s', async () => {
    const { ask, signUp } = await setup();
    const cookie = await signUp();
    expect((await ask(`/api/games/${randomId()}/state`, { headers: { cookie } })).status).toBe(404);
    expect((await ask('/api/games/not-an-id/state', { headers: { cookie } })).status).toBe(404);
  });
});

describe('memory', () => {
  it('remembers small things for a game, forgets them, and keeps them to their owner', async () => {
    const { send, signUp, newGame } = await setup();
    const cookie = await signUp('sam@example.com');
    const { game } = await newGame(cookie);
    expect(await (await send('GET', `/api/games/${game.id}/memory`, undefined, cookie)).json()).toEqual({ memory: {} });
    expect((await send('PUT', `/api/games/${game.id}/memory`, { key: 'heard:c1', value: '2026-12-11T10:00:00.000Z' }, cookie)).status).toBe(200);
    expect((await send('PUT', `/api/games/${game.id}/memory`, { key: 'seen', value: { n: 2 } }, cookie)).status).toBe(200);
    expect((await send('PUT', `/api/games/${game.id}/memory`, { key: 'heard:c1', value: '2026-12-11T11:00:00.000Z' }, cookie)).status).toBe(200);
    expect(await (await send('GET', `/api/games/${game.id}/memory`, undefined, cookie)).json()).toEqual({ memory: { 'heard:c1': '2026-12-11T11:00:00.000Z', seen: { n: 2 } } });
    expect((await send('PUT', `/api/games/${game.id}/memory`, { key: 'seen', value: null }, cookie)).status).toBe(200);
    expect(await (await send('GET', `/api/games/${game.id}/memory`, undefined, cookie)).json()).toEqual({ memory: { 'heard:c1': '2026-12-11T11:00:00.000Z' } });
    // A key or a value out of bounds is refused.
    expect((await send('PUT', `/api/games/${game.id}/memory`, { key: '', value: 1 }, cookie)).status).toBe(400);
    expect((await send('PUT', `/api/games/${game.id}/memory`, { key: 'k'.repeat(201), value: 1 }, cookie)).status).toBe(400);
    expect((await send('PUT', `/api/games/${game.id}/memory`, { key: 'big', value: 'x'.repeat(3000) }, cookie)).status).toBe(413);
    // Another person can neither read nor write it, and it goes with the game.
    const eve = await signUp('eve@example.com', '10.0.0.2');
    expect((await send('GET', `/api/games/${game.id}/memory`, undefined, eve)).status).toBe(404);
    expect((await send('PUT', `/api/games/${game.id}/memory`, { key: 'heard:c1', value: 'x' }, eve)).status).toBe(404);
    expect((await send('GET', `/api/games/${game.id}/memory`, undefined, '')).status).toBe(401);
    expect((await send('DELETE', `/api/games/${game.id}`, {}, cookie)).status).toBe(200);
    expect((await send('GET', `/api/games/${game.id}/memory`, undefined, cookie)).status).toBe(404);
  });
});

describe('saved state', () => {
  it('keeps where the player stood, checked and trimmed to what the game saves', async () => {
    const { ask, send, signUp, newGame } = await setup();
    const cookie = await signUp();
    const { game } = await newGame(cookie);
    expect(await (await ask(`/api/games/${game.id}/state`, { headers: { cookie } })).json()).toEqual({ state: null, savedAt: null });
    const put = await send('PUT', `/api/games/${game.id}/state`, { room: 'den', x: 3.14159, z: -2, yaw: 1.5, pitch: 'up', pixels: 'retro', extra: 'dropped' }, cookie);
    expect(put.status).toBe(200);
    const got = await (await ask(`/api/games/${game.id}/state`, { headers: { cookie } })).json();
    expect(got.state).toEqual({ v: 1, room: 'den', x: 3.142, z: -2, yaw: 1.5, pitch: 0, pixels: 'retro' });
    expect(typeof got.savedAt).toBe('number');
    // The list of games carries it too, for "Continue".
    const [listed] = (await (await ask('/api/games', { headers: { cookie } })).json()).games;
    expect(listed.state.room).toBe('den');
  });

  it('refuses a state with no room, and one too large', async () => {
    const { send, signUp, newGame } = await setup();
    const cookie = await signUp();
    const { game } = await newGame(cookie);
    expect((await send('PUT', `/api/games/${game.id}/state`, { x: 1 }, cookie)).status).toBe(400);
    expect((await send('PUT', `/api/games/${game.id}/state`, { room: 'x'.repeat(3000) }, cookie)).status).toBe(413);
  });
});
