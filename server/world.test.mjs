import { beforeEach, afterEach, it, expect } from 'vitest';
import { createApi } from './api.mjs';
import { openSqlite } from './sqlite.mjs';
import { createStore } from './store.mjs';
import { randomId } from './crypto.mjs';
import { scope } from './world/store.mjs';
import { tools } from './world/schema.mjs';

let db, api, cookie, base, token;
const host = 'https://game.example';
function request(path, body, headers = {}, method = 'POST') {
  return api(
    new Request(new URL(path, host), {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: body === undefined ? undefined : body instanceof Uint8Array ? body : JSON.stringify(body),
    }),
  );
}
async function session(path, body, method = 'POST') {
  const r = await request(path, body, { cookie }, method);
  const data = await r.json();
  expect(r.ok, data.error).toBe(true);
  return data;
}
const play = (name, args) => session(base + '/ops/' + name, args);
const auth = (t) => ({ authorization: 'Bearer ' + t });
const rpc = (method, params = {}, t = token, headers = {}) =>
  request('/mcp', { jsonrpc: '2.0', id: 1, method, params }, { ...auth(t), ...headers });
async function call(name, args = {}, t = token, error) {
  const r = await rpc('tools/call', { name, arguments: args }, t);
  const { result } = await r.json();
  if (error) {
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(error);
    return;
  }
  expect(result.isError, result.content[0].text).toBeFalsy();
  return result.structuredContent;
}
const mint = (name) => session(base + '/tokens', { name });
beforeEach(async () => {
  db = await openSqlite();
  api = createApi({ store: createStore(db), tokenSecret: btoa('x'.repeat(32)) });
  const r = await request('/api/signup', { email: 'test@example.invalid', password: randomId(32) });
  cookie = r.headers.get('set-cookie').split(';')[0];
  const { worlds } = await session('/api/worlds', undefined, 'GET');
  base = '/api/worlds/' + worlds[0].id;
  token = (await mint('home')).token;
});
afterEach(() => db.close());

it('discovers the same tools with current metadata and legacy initialization', async () => {
  expect((await (await rpc('initialize', { protocolVersion: '2025-11-25' })).json()).result.protocolVersion).toBe('2025-11-25');
  const v = '2026-07-28';
  const params = { _meta: { 'io.modelcontextprotocol/protocolVersion': v, 'io.modelcontextprotocol/clientCapabilities': {} } };
  const headers = { 'mcp-protocol-version': v, 'mcp-method': 'server/discover' };
  expect((await (await rpc('server/discover', params, token, headers)).json()).result.supportedVersions).toContain(v);
  expect((await rpc('tools/list', params, token, headers)).status).toBe(400);
  const list = (await (await rpc('tools/list', params, token, { ...headers, 'mcp-method': 'tools/list' })).json()).result;
  expect(list.resultType).toBe('complete');
  expect(list.tools.map((t) => t.name)).toEqual(Object.keys(tools));
  expect((await call('get_guide')).kinds.note.shape).toBe('words');
  expect((await rpc('ping', {}, token, { origin: 'https://elsewhere.test' })).status).toBe(403);
  expect((await request('/mcp', undefined, auth(token), 'GET')).status).toBe(405);
  expect((await request('/mcp', { jsonrpc: '2.0', method: 'notifications/initialized' }, auth(token))).status).toBe(202);
});
it('keeps secrets hashed, refuses other sessions, bad and revoked keys', async () => {
  const b = await mint('other');
  expect((await db.first('SELECT hash FROM tokens WHERE id=?', [b.id])).hash).not.toBe(b.token);
  expect((await rpc('ping', {}, randomId(32))).status).toBe(401);
  await call('get_world', {}, b.token);
  const list = await session(base + '/tokens', undefined, 'GET');
  expect(list.tokens.find((t) => t.id === b.id).last_use).toBeGreaterThan(0);
  expect(JSON.stringify(list)).not.toContain(b.token);
  const other = await request('/api/signup', { email: 'other@example.invalid', password: randomId(32) });
  expect((await request(base + '/tokens', { name: 'oops' }, { cookie: other.headers.get('set-cookie') })).status).toBe(404);
  await session(base + '/tokens/' + b.id, {}, 'DELETE');
  expect((await rpc('ping', {}, b.token)).status).toBe(401);
});
it('preserves independent player and agent edits and reports changes in order', async () => {
  const { id } = await call('create_thing', { kind: 'list', title: 'Today' });
  const place = { room: 'study', surface: 'left', x: 2, y: 2 };
  await play('move_thing', { id, place });
  await play('set_note', { id, note: 'Add books' });
  const mark = await play('add_mark', { id, type: 'tick', value: { item: 'a', done: true } });
  expect((await rpc('tools/call', { name: 'add_mark' })).status).toBe(200);
  expect((await (await rpc('tools/call', { name: 'set_note' })).json()).error.code).toBe(-32602);
  const content = { items: [{ id: 'a', text: 'Book' }] };
  await call('set_content', { id, content });
  const t = await call('get_thing', { id });
  expect(t).toMatchObject({ place, content, placed_by: 'player', note: 'Add books', marks: [{ id: mark.id, carried_at: null }] });
  expect((await call('list_requests')).requests[0].id).toBe(id);
  await call('resolve_request', { id, reply: 'Ready' });
  expect((await call('list_requests')).requests).toHaveLength(0);
  expect((await call('list_marks', { mine: true, pending: true })).marks[0].id).toBe(mark.id);
  await call('mark_carried', { id: mark.id });
  expect((await call('list_marks', { pending: true })).marks).toHaveLength(0);
  await call('move_thing', { id, put_away: true }, token, /force/);
  await call('move_thing', { id, put_away: true, force: true });
  expect(await call('get_thing', { id })).toMatchObject({ place: null, content, reply: 'Ready' });
  const first = await call('list_events', { after: 4, limit: 2 });
  expect(first.events.map((e) => e.seq)).toEqual([5, 6]);
  const rest = await call('list_events', { after: first.next });
  expect(rest.events.map((e) => e.type)).toEqual([
    'request.opened',
    'mark.added',
    'thing.content',
    'request.resolved',
    'mark.carried',
    'thing.moved',
  ]);
});
it('sync is atomic, source-local and silent on replay, including after put-away', async () => {
  const b = (await mint('family')).token;
  const item = { kind: 'note', ref: 'r', content: { text: 'Hello' } };
  const batch = { things: [item] };
  expect((await call('sync', batch)).made).toEqual(['r']);
  await call('sync', batch, b);
  const { things } = await call('get_world', { mine: true });
  expect(things.map((t) => t.source)).toEqual(['home']);
  expect((await call('get_world', { mine: true }, b)).things[0].source).toBe('family');
  const id = things[0].id;
  const { seq } = await play('move_thing', { id, put_away: true });
  expect((await call('sync', batch)).untouched).toEqual(['r']);
  expect((await call('list_events', { after: seq })).events).toEqual([]);
  item.content.text = 'Changed';
  await call('sync', { things: [item, { ...item, ref: 'bad', content: { value: 1 } }] }, token, /words/);
  expect((await call('get_thing', { id })).content.text).toBe('Hello');
  expect((await call('sync', batch)).changed).toEqual(['r']);
  expect((await call('get_thing', { id })).place).toBeNull();
});
it('checks bounds, collisions, compatible swaps and empty rooms', async () => {
  const room = await call('create_room', { name: 'Reading' });
  await call('update_room', { id: room.id, width: 3 });
  const place = { room: room.id, surface: 'back', x: 5, y: 1 };
  const { id } = await call('create_thing', { kind: 'note', place });
  for (const x of [5, 7]) await call('create_thing', { kind: 'note', place: { ...place, x } }, token, /Try place .*"x"/);
  const second = await call('create_thing', { kind: 'note', place: { room: room.id, surface: 'back' } });
  expect(second.place.x).not.toBe(5);
  await call('update_room', { id: room.id, width: 2 }, token, /Try place/);
  await call('update_thing', { id, kind: 'jar' }, token, /Choose another/);
  await call('update_thing', { id, kind: 'sign', flag: true });
  await call('delete_room', { id: room.id }, token, /empty/);
  await call('delete_thing', { id });
  await call('delete_thing', { id: second.id });
  await call('delete_room', { id: room.id });
});
it('caps feeds and ignores identical line retries', async () => {
  const { id } = await call('create_thing', { kind: 'journal' });
  const lines = Array.from({ length: 100 }, (_, i) => ({ id: String(i), text: 'ok', at: 'today' }));
  await call('add_lines', { id, lines });
  const extra = { id, lines: [{ ...lines[0], id: 'extra' }] };
  await call('add_lines', extra);
  expect((await call('add_lines', extra)).changed).toBe(false);
  const t = await call('get_thing', { id });
  expect(t.content.lines).toHaveLength(100);
  expect(t.content.lines[0].id).toBe('1');
});
it('scopes single-use uploads, image reads and content references to a world', async () => {
  const { url, picture } = await call('start_upload');
  const other = await session('/api/worlds', { name: 'Other' });
  const b = await session('/api/worlds/' + other.id + '/tokens', { name: 'other' });
  const bytes = Uint8Array.from(
    atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='),
    (c) => c.charCodeAt(0),
  );
  const put = (t, body) => request(url, body, { ...auth(t), 'content-type': 'image/png' }, 'PUT');
  expect((await put(b.token, bytes)).status).toBe(404);
  expect((await put(token, new Uint8Array(1000001))).status).toBe(413);
  expect((await put(token, bytes)).status).toBe(201);
  expect((await put(token, bytes)).status).toBe(404);
  expect((await request(url, undefined, auth(b.token), 'GET')).status).toBe(404);
  for (const headers of [{ cookie }, auth(token)]) {
    const r = await request(url, undefined, headers, 'GET');
    expect(r.headers.get('content-security-policy')).toContain('sandbox');
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(bytes);
  }
  const args = { kind: 'frame', content: { pictures: [{ picture }] } };
  const { id } = await call('create_thing', args);
  await call('create_thing', args, b.token, /uploaded picture/);
  await call('get_thing', { id }, b.token, /thing id/);
});
it('rolls back a stale write with its event', async () => {
  const w = await db.first('SELECT * FROM worlds');
  const scoped = scope(db, w.owner, w.id);
  await call('create_room', { name: 'First' });
  await expect(scoped.commit(w.seq, [{ statement: ['DELETE FROM rooms'], event: {} }])).rejects.toThrow(/concurrently/);
  expect((await call('get_world')).rooms).toHaveLength(4);
});
