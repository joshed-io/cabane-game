import { resolveSound, soundFile } from '../shared/sounds.mjs';
import { beforeEach, afterEach, it, expect } from 'vitest';
import { createApi } from './api.mjs';
import { openSqlite } from './sqlite.mjs';
import { createStore } from './store.mjs';
import { randomId } from './crypto.mjs';
import { scope } from './world/store.mjs';
import { tools } from './world/schema.mjs';

import { disk } from './disk.mjs';
import { maintain } from './files.mjs';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
let folder, files;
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
  files = disk(folder = mkdtempSync('.check-'));
  api = createApi({ files, store: createStore(db) });
  const r = await request('/api/signup', { email: 'test@example.invalid', password: randomId(32) });
  cookie = r.headers.get('set-cookie').split(';')[0];
  const { worlds } = await session('/api/worlds', undefined, 'GET');
  base = '/api/worlds/' + worlds[0].id;
  token = (await mint('home')).token;
});
afterEach(() => { db.close(); rmSync(folder, { recursive: true, force: true }); });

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
it('lets both doors write the same content and place, recording each actor', async () => {
  const { id, seq } = await call('create_thing', { kind: 'choice' });
  const place = { room: 'study', surface: 'left', x: 2, y: 1 };
  await play('move_thing', { id, place });
  await play('set_content', { id, content: { prompt: 'Today?', answer: 'Read' } });
  expect(await call('get_thing', { id })).toMatchObject({ place, content: { answer: 'Read' } });
  const content = { prompt: 'Today?', answer: 'Walk' };
  await call('set_content', { id, content });
  expect((await play('get_thing', { id })).place).toMatchObject(place);
  await call('move_thing', { id, place: { ...place, x: 4 } });
  const t = await play('get_thing', { id });
  expect(t).toMatchObject({ place: { x: 4 }, content });
  expect(Object.keys(t).sort()).toEqual(['content', 'flag', 'id', 'kind', 'place', 'ref', 'title']);
  const first = await call('list_events', { after: seq, limit: 2 });
  expect(first.events.map((e) => [e.seq, e.type, e.actor])).toEqual([
    [seq + 1, 'thing.moved', 'player'],
    [seq + 2, 'thing.content', 'player'],
  ]);
  const rest = await play('list_events', { after: first.next });
  expect(rest.events.map((e) => [e.seq, e.type, e.actor])).toEqual([
    [seq + 3, 'thing.content', 'home'],
    [seq + 4, 'thing.moved', 'home'],
  ]);
  await play('delete_thing', { id });
  await call('get_thing', { id }, token, /thing id/);
});
it('patches one item in place, adds and removes by id, and whole writes replace ticks', async () => {
  const items = [
    { id: 'one', text: 'Book', detail: 'A' },
    { id: 'two', text: 'Other', done: true },
  ];
  const { id } = await call('create_thing', { kind: 'list', content: { items } });
  const tick = { id, items: [{ id: 'one', done: true }] };
  await play('update_items', tick);
  expect((await call('get_thing', { id })).content.items).toEqual([{ ...items[0], done: true }, items[1]]);
  expect((await call('update_items', tick)).changed).toBe(false);
  await call('update_items', { id, items: [{ id: 'new', done: true }] }, token, /text/);
  await call('update_items', { id, items: [{ id: 'one', done: false }], remove: ['one'] }, token, /remove/);
  await call('update_items', { id, items: [{ id: 'three', text: 'New' }], remove: ['two'] });
  expect((await play('get_thing', { id })).content.items).toEqual([
    { ...items[0], done: true },
    { id: 'three', text: 'New' },
  ]);
  await call('set_content', { id, content: { items } });
  expect((await play('get_thing', { id })).content.items).toEqual(items);
});
it('edits pages and lines through either door, validating the resulting shape', async () => {
  for (const [kind, key, fields] of [
    ['diary', 'pages', { title: 'Today' }],
    ['journal', 'lines', { at: 'today' }],
  ]) {
    const { id } = await play('create_thing', { kind });
    await call('update_items', { id, items: [{ id: 'a', text: 'Start', ...fields }] });
    await play('update_items', { id, items: [{ id: 'a', text: 'End' }] });
    await call('update_items', { id, items: [{ id: 'a', done: true }] }, token, /accepts only/);
    expect((await call('get_thing', { id })).content[key]).toEqual([{ id: 'a', text: 'End', ...fields }]);
    await call('update_items', { id, remove: ['a'] });
    expect((await call('get_thing', { id })).content[key]).toEqual([]);
  }
});
it('upserts atomically by world-wide ref and stays silent on replay', async () => {
  const b = (await mint('other')).token;
  const item = { kind: 'note', ref: 'r', content: { text: 'Hello' } };
  const batch = { things: [item] };
  const { made, seq } = await call('upsert_things', batch);
  expect(made).toEqual(['r']);
  await call('create_thing', item, b, /already used/);
  expect((await call('upsert_things', batch, b)).untouched).toEqual(['r']);
  expect((await call('list_events', { after: seq })).events).toEqual([]);
  const t = (await call('get_world')).things.find((t) => t.ref === 'r');
  item.content.text = 'Changed';
  await call('upsert_things', { things: [item, { ...item, ref: 'bad', content: { value: 1 } }] }, token, /words/);
  expect((await call('get_thing', { id: t.id })).content.text).toBe('Hello');
  expect((await call('upsert_things', batch, b)).changed).toEqual(['r']);
  expect(await call('get_thing', { id: t.id })).toMatchObject({ place: t.place, content: item.content });
});
it('exposes just the shared tools and rejects retired fields', async () => {
  const list = (await (await rpc('tools/list')).json()).result.tools;
  expect(list.map((t) => t.name)).toEqual([
    'get_guide',
    'get_world',
    'get_thing',
    'create_room',
    'update_room',
    'delete_room',
    'create_thing',
    'set_content',
    'update_items',
    'add_lines',
    'update_thing',
    'move_thing',
    'delete_thing',
    'upsert_things',
    'list_events',
    'start_upload',
  ]);
  expect((await db.first("SELECT count(*) n FROM sqlite_master WHERE name='marks'")).n).toBe(0);
  await call('move_thing', { id: 'x', put_away: true }, token, /accepts only/);
  await call('get_world', { mine: true }, token, /accepts only/);
  await call('update_room', { id: 'study', note: 'Books' });
  expect((await play('update_room', { id: 'study', note: 'Art' })).note).toBe('Art');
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
const png = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='),
  (c) => c.charCodeAt(0),
);

const upload = (url, body = png, headers = {}) => request(url, body, { 'content-type': 'image/png', ...headers }, 'PUT');

it('accepts just the address once, scopes the write and keeps reads private', async () => {
  const { url, picture } = await call('start_upload');
  const args = { kind: 'frame', content: { pictures: [{ picture }] } };
  await call('create_thing', args, token, /uploaded picture/);
  const other = await session('/api/worlds', { name: 'Other' });
  const wrongWorld = url.replace(base, '/api/worlds/' + other.id);
  const refused = async (target) => {
    const response = await upload(target);
    expect(response.status).toBe(404);
    return response.text();
  };
  const missing = await refused(url.replace(picture, randomId()));
  expect(await refused(wrongWorld)).toBe(missing);
  expect((await upload(url, png, { origin: 'https://other.example' })).status).toBe(403);
  expect((await upload(url, png, { 'content-type': 'image/jpeg' })).status).toBe(415);
  expect((await upload(url, new Uint8Array(1000001))).status).toBe(413);
  const results = await Promise.all([upload(url), upload(url)]);
  expect(results.map(r => r.status).sort()).toEqual([201, 404]);
  expect(await refused(url)).toBe(missing);
  await call('create_thing', args);
  expect((await request(url, undefined, {}, 'GET')).status).toBe(401);
  expect((await request(wrongWorld, undefined, { cookie }, 'GET')).status).toBe(404);
  const expired = await call('start_upload');
  api = createApi({ store: createStore(db), now: () => expired.expires });
  expect(await refused(expired.url)).toBe(missing);
});

it('accepts a session upload at the size limit and caps reservations at 100', async () => {
  const { url } = await play('start_upload', {});
  const bytes = new Uint8Array(1000000);
  bytes.set(png);
  expect((await upload(url, bytes, { cookie })).status).toBe(201);
  for (let i = 1; i < 99; i++) await call('start_upload');
  const reserve = () => rpc('tools/call', { name: 'start_upload', arguments: {} });
  const results = await Promise.all([reserve(), reserve()]);
  const replies = await Promise.all(results.map(r => r.json()));
  expect(replies.filter(r => r.result.isError)).toHaveLength(1);
  await call('start_upload', {}, token, /Picture limit/);
});
it('scopes single-use uploads, image reads and content references to a world', async () => {
  const { url, picture } = await call('start_upload');
  const other = await session('/api/worlds', { name: 'Other' });
  const b = await session('/api/worlds/' + other.id + '/tokens', { name: 'other' });
  const card = { kind: 'card', content: { text: 'Mix', picture } };
  await call('create_thing', card, token, /uploaded picture/);
  const bytes = png;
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
  await call('create_thing', card, b.token, /uploaded picture/);
  const saved = await play('create_thing', card);
  const image = 'https://example.org/photo.jpg';
  await call('set_content', { id: saved.id, content: { ...card.content, url: image } }, token, /exactly one/);
  await call('set_content', { id: saved.id, content: { text: '', url: 'http://example.org' } }, token, /HTTPS/);
  await call('upsert_things', { things: [{ ref: 'dish', kind: 'card', content: { text: '', url: image } }] });
  await call('create_thing', { ...card, kind: 'sign' });
  await call('get_thing', { id }, b.token, /thing id/);
});
it('rolls back a stale write with its event', async () => {
  const w = await db.first('SELECT * FROM worlds');
  const scoped = scope(db, w.owner, w.id);
  await call('create_room', { name: 'First' });
  await expect(scoped.commit(w.seq, [{ statement: ['DELETE FROM rooms'], event: {} }])).rejects.toThrow(/concurrently/);
  expect((await call('get_world')).rooms).toHaveLength(4);
});

it('scopes batched reads, settings and resume to the owner, preserving independent updates', async () => {
  const w = await play('get_world', {});
  const ids = w.things.map((t) => t.id);
  const rows = await session(base + '/things', { ids });
  expect(rows).toEqual([await call('get_thing', { id: ids[0] })]);
  const prefs = { name: 'Alpine', time: 'dusk', yard: false, pixels: 'retro' };
  const state = { room: 'study', x: 10, z: 11, yaw: 0.7, pitch: -0.5 };
  await session(base + '/state', state, 'PUT');
  await session(base + '/settings', prefs, 'PATCH');
  await session(base + '/settings', prefs, 'PATCH');
  const data = await call('get_world');
  expect(data.name).toBe('Alpine');
  expect(data.settings).toMatchObject({ time: 'dusk', yard: false, pixels: 'retro', last_place: state });
  expect(data.seq).toBe(w.seq + 1);
  const other = await request('/api/signup', { email: 'other@example.invalid', password: randomId(32) });
  const headers = { cookie: other.headers.get('set-cookie').split(';')[0] };
  for (const [path, args, method] of [
    ['things', { ids }, 'POST'],
    ['state', state, 'PUT'],
    ['settings', prefs, 'PATCH'],
  ]) {
    expect((await request(base + '/' + path, args, headers, method)).status).toBe(404);
  }
  expect(await db.all("SELECT name FROM sqlite_master WHERE name IN ('games','game_memory','game_state')")).toEqual([]);
});

it('identifies only confirmed rollbacks as stale after server retries run out', async () => {
  const batch = db.batch;
  let attempts = 0;
  db.batch = async () => {
    attempts++;
    throw Error('world_conflict');
  };
  try {
    const r = await request(base + '/ops/create_room', { name: 'Garden' }, { cookie });
    expect(r.status).toBe(409);
    expect((await r.json()).stale).toBe(true);
    expect(attempts).toBe(3);
  } finally {
    db.batch = batch;
  }
});

it('rings once per world per five minutes after player commits only, even after rotation or failure', async () => {
  const { createHmac } = await import('node:crypto');
  const sent = [];
  let time = Date.now();
  const options = {
    store: createStore(db),
    now: () => time,
    send(url, init) {
      sent.push({ url, ...init });
      throw Error('offline');
    },
  };
  api = createApi(options);
  const path = base + '/doorbell';
  const url = 'https://receiver.example/hook';
  const enable = () => session(path, { url }, 'PUT');
  for (const bad of [
    'http://example.org',
    'https://127.1',
    'https://[::1]',
    'https://user@example.com',
    'https://test.localhost',
  ])
    expect((await request(path, { url: bad }, { cookie }, 'PUT')).status).toBe(400);
  const other = await request('/api/signup', { email: 'two@example.invalid', password: randomId(32) });
  expect((await request(path, { url }, { cookie: other.headers.get('set-cookie') }, 'PUT')).status).toBe(404);
  expect((await request(path, { url }, auth(token), 'PUT')).status).toBe(401);
  const { secret } = await enable();
  expect(await session(path, undefined, 'GET')).toEqual({ url });
  const w = await call('get_world');
  expect(JSON.stringify(w)).not.toContain(secret);
  expect(JSON.stringify(w)).not.toContain(url);
  const { id } = await call('create_thing', { kind: 'note', content: { text: 'private' } });
  await play('set_content', { id, content: { text: 'private' } });
  expect(sent).toHaveLength(0);
  const { seq } = await play('set_content', { id, content: { text: 'new' } });
  function verify(index, key, seq) {
    const body = JSON.stringify({ world: w.id, seq });
    expect(sent[index]).toMatchObject({
      url,
      method: 'POST',
      body,
      headers: { 'X-Cabanon-Signature': 'sha256=' + createHmac('sha256', key).update(body).digest('hex') },
    });
  }
  verify(0, secret, seq);
  api = createApi(options);
  const rotated = await enable();
  expect(rotated.secret).not.toBe(secret);
  time += 299999;
  await play('update_thing', { id, title: 'Before' });
  expect(sent).toHaveLength(1);
  time++;
  await call('update_thing', { id, title: 'Silent' });
  expect(sent).toHaveLength(1);
  await session(base + '/settings', { name: 'After', time: 'day', yard: true, pixels: 'smooth' }, 'PATCH');
  verify(1, rotated.secret, seq + 3);
  await session(path, {}, 'DELETE');
  time += 300000;
  await play('delete_thing', { id });
  expect(sent).toHaveLength(2);
});

it('allows just one simultaneous claim and ignores edits before setup', async () => {
  const { ring } = await import('./world/doorbell.mjs');
  const { id, seq } = await call('get_world');
  const { owner } = await db.first('SELECT owner FROM worlds WHERE id=?', [id]);
  const scoped = scope(db, owner, id);
  await session(base + '/doorbell', { url: 'https://receiver.example/' }, 'PUT');
  let count = 0;
  const claim = (s) => ring(scoped, s, Date.now(), () => count++);
  await claim(seq);
  expect(count).toBe(0);
  await play('create_thing', { kind: 'note' });
  await Promise.all([claim(seq + 1), claim(seq + 1)]);
  expect(count).toBe(1);
});

it('checks resolved Node destinations before connecting', async () => {
  const { publicAddress } = await import('./send.mjs');
  for (const ip of ['10.0.0.1', '127.0.0.1', '169.254.169.254', '::1', '::ffff:127.0.0.1', 'fc00::1', 'fe80::1'])
    expect(publicAddress(ip)).toBe(false);
  expect(publicAddress('1.1.1.1')).toBe(true);
});

it('retains the original on failed verification and removes files after cascading deletes', async () => {
  const { picture, url } = await call('start_upload');
  await db.run("UPDATE pictures SET bytes=?,mime='image/png' WHERE id=?", [png, picture]);
  await expect(maintain(db, { ...files, get: async () => new Response('bad') })).rejects.toThrow(/verification/);
  const read = async () => new Uint8Array(await (await request(url, undefined, { cookie }, 'GET')).arrayBuffer());
  expect(await read()).toEqual(png);
  await maintain(db, files);
  expect(await db.first('SELECT bytes,size FROM pictures')).toEqual({ bytes: null, size: png.length });
  expect(await read()).toEqual(png);
  await db.run('DELETE FROM worlds');
  await db.run('UPDATE file_cleanup SET due=0');
  await maintain(db, files);
  expect(readdirSync(folder)).toEqual([]);
});

it.each([['room', 'keys'], ['hall', 'piano'], ['yard', 'birds']])(
  'keeps %s as a hidden alias for %s', async (alias, name) => {
    const { sounds } = await call('get_guide');
    expect(Object.keys(sounds)).toHaveLength(8);
    expect(sounds[alias]).toBeUndefined();
    expect(tools.update_room.description).not.toContain(alias + ' —');
    const stored = await call('update_room', { id: 'study', sound: alias });
    expect(resolveSound(stored.sound)).toBe(name);
    expect(resolveSound(name)).toBe(name);
    expect(soundFile(name)).toBe(alias);
    await call('update_room', { id: 'study', sound: 'rain' }, token, new RegExp(name + ' —'));
  },
);

it('offers the same named sounds for ordinary rooms, hall and yard', async () => {
  const { sounds } = await call('get_guide');
  expect(Object.keys(sounds)).toContain('harp');
  for (const [sound, description] of Object.entries(sounds)) {
    expect(tools.update_room.description).toContain(sound + ' — ' + description);
    await call('update_room', { id: 'study', sound });
  }
  for (const id of ['hall', 'yard']) {
    await call('update_room', { id, sound: 'harp' });
    await call('update_room', { id, sound: 'constructor' }, token, /keys .*harp .*none/);
    expect((await play('get_world', {})).rooms.find(r => r.id === id).sound).toBe('harp');
  }
});

it('accepts private MP3s only for sound and shares room changes across both doors', async () => {
  const { sound, url, max_bytes } = await call('start_upload', { type: 'sound' });
  expect(max_bytes).toBe(5000000);
  const patch = { id: 'study', sound, volume: 0.4 };
  await call('update_room', patch, token, /uploaded sound/);
  const headers = { 'content-type': 'audio/mpeg' };
  expect((await upload(url, png, headers)).status).toBe(415);
  expect((await upload(url, new Uint8Array(max_bytes + 1), headers)).status).toBe(413);
  const body = new Uint8Array(max_bytes);
  body.set([255,251,144,0]);
  expect((await upload(url, body, headers)).status).toBe(201);
  expect((await request(url, undefined, { cookie }, 'GET')).headers.get('content-type')).toBe('audio/mpeg');
  await call('create_thing', { kind: 'frame', content: { pictures: [{ picture: sound }] } }, token, /uploaded picture/);
  await call('update_room', patch);
  expect(await play('update_room', patch)).toMatchObject(patch);
  await call('update_room', { ...patch, volume: 2 }, token, /between/);
  await play('update_room', { id: 'study', sound: 'none' });
  expect((await call('get_world')).rooms.find(r => r.id === 'study').sound).toBe('none');
  const other = await session('/api/worlds', { name: 'Other' });
  const b = await session('/api/worlds/' + other.id + '/tokens', { name: 'other' });
  await call('update_room', patch, b.token, /uploaded sound/);
});
it('keeps listening preferences with the account and out of MCP', async () => {
  const path = '/api/worlds/audio';
  const audio = { muted: true, volume: 0.24 };
  await session(path, audio, 'PUT');
  expect(await session(path, undefined, 'GET')).toEqual(audio);
  expect((await request(path, undefined, auth(token), 'GET')).status).toBe(401);
  expect((await request(path, { ...audio, volume: -1 }, { cookie }, 'PUT')).status).toBe(400);
});

it('reserves the real doorways for both writers and for the automatic search', async () => {
  const spot = (room, surface, x, y = 1.5) => ({ room, surface, x, y });
  const { id } = await call('create_thing', { kind: 'note', place: spot('hall', 'left', 10) });
  const south = await call('create_room', { name: 'South' });
  for (const place of [
    spot('study', 'front', 3), spot('study', 'front', 4.6), spot(south.id, 'front', 5),
    spot('hall', 'left', 13), spot('hall', 'right', -5), spot('hall', 'front', 7),
    spot('hall', 'back', 3), spot('study', 'end', 2),
  ]) {
    await call('create_thing', { kind: 'note', place }, token, /No wall here/);
    await call('move_thing', { id, place }, token, /No wall here/);
    expect((await request(base + '/ops/move_thing', { id, place }, { cookie })).status).toBe(409);
  }
  for (const place of [spot('study','floor',5,0.8), spot('hall','floor',0.9,13), spot('hall','floor',7,13), spot('hall','floor',1,1)])
    await call('create_thing', { kind: 'table', place }, token, /Keep doorway clear/);
  const auto = await call('create_thing', { kind: 'note', place: { room: 'study', surface: 'front' } });
  expect(auto.place.x).toBeCloseTo(4.7);
  for (const place of [spot('hall','right',-2),spot('hall','end',4),spot('hall','left',10)])
    expect((await call('move_thing', { id, place })).place).toMatchObject(place);
  await call('update_room', { id: 'study', width: 3 }, token, /Move thing/);
  await call('create_room', { name: 'Extension' });
  expect((await call('get_thing', { id })).place).toMatchObject(spot('hall','left',10));
});

it('keeps a legacy doorway piece readable and movable without silently repairing it', async () => {
  const { things } = await call('get_world');
  const { id } = things[0];
  const old = { room:'study', surface:'front', x:3, y:1.5, size:1, turn:0 };
  await db.run("UPDATE things SET data=json_set(data,'$.place',json(?)) WHERE id=?", [JSON.stringify(old), id]);
  await call('create_room', { name: 'Annex' });
  expect((await call('get_thing',{ id })).place).toEqual(old);
  await play('move_thing',{ id, place:{ ...old, x:1 } });
  expect((await call('get_thing',{ id })).place.x).toBe(1);
});

it('keeps long cards at their catalogue footprint and preserves an upload on a player edit', async () => {
  const { url, picture } = await call('start_upload');
  expect((await upload(url)).status).toBe(201);
  const place = { room: 'study', surface: 'back', x: 4, y: 1.5 };
  const { id } = await call('create_thing', { kind: 'card', place, content: { text: '', picture } });
  const content = { text: 'A new paragraph. '.repeat(1000), picture, link: 'https://example.org/' };
  await play('set_content', { id, content });
  expect((await call('get_thing', { id })).content).toEqual(content);
  await call('create_thing', { kind: 'card', place: { ...place, x: 5.3 } });
});

it('reserves the grown board without moving it or exposing content in metadata', async () => {
  const place = { room: 'study', surface: 'back', x: 4, y: 1.5 };
  const { id } = await call('create_thing', { kind: 'sign', place, content: { text: 'Play' } });
  const clock = { kind: 'clock', place: { ...place, x: 5.5 } };
  const content = { text: 'A new paragraph. '.repeat(30) };
  await play('set_content', { id, content });
  await call('create_thing', clock, token, /overlapping/);
  await call('set_content', { id, content: { text: 'Small' } });
  await call('create_thing', clock);
  await call('set_content', { id, content });
  expect((await call('get_thing', { id })).place).toMatchObject(place);
  expect((await call('get_world')).things.find(t => t.id === id)).not.toHaveProperty('content');
});

it('checks dates through both doors, including patches and look changes', async () => {
  const content = { items: [{ id: 'orsay', text: 'Closing' }] };
  const error = /timeline entry orsay needs a valid date/;
  await call('create_thing', { kind: 'timeline', content }, token, error);
  await call('upsert_things', { things: [{ kind: 'timeline', ref: 'a', content }] }, token, error);
  const { id } = await play('create_thing', { kind: 'list', content });
  await call('update_thing', { id, kind: 'timeline' }, token, error);
  await play('update_items', { id, items: [{ id: 'orsay', detail: '2027-01-10. Orsay' }] });
  await call('update_thing', { id, kind: 'timeline' });
  await call('set_content', { id, content }, token, error);
  const res = await request(base + '/ops/update_items', { id, items: [{id:'orsay', date:'2027-02-29'}] }, { cookie });
  expect((await res.json()).error).toMatch(error);
  const dates = {items:[{id:'one', text:'Closing', date:'2028-02-29'}]};
  await call('set_content', {id, content:dates});
  await call('update_thing',{id,kind:'calendar'},token,/Include place/);
  for (const kind of ['upcoming','calendar','month']) {
    await call('update_thing', {id, kind, ...(kind === 'upcoming' ? {} : {place:{room:'study'}})});
    expect((await call('get_thing',{id})).content).toEqual(dates);
  }
  // A thing stored before the check, holding an entry its kind can't date, still takes a title and a flag.
  const { id: old } = await play('create_thing', { kind: 'list', content });
  await db.run("UPDATE things SET data=json_set(data,'$.kind','timeline') WHERE id=?", [old]);
  expect((await call('update_thing', { id: old, title: 'Renamed', flag: true })).title).toBe('Renamed');
  await call('update_thing', { id: old, kind: 'upcoming' }, token, /upcoming entry orsay needs a valid date/);
  const legacy = {label:'Marks',points:[{t:'2026-12-10', v:1}]};
  await play('set_content', {id, content:legacy});
  await call('update_items', {id,items:dates.items},token,/legacy/);
  expect((await call('get_thing',{id})).content).toEqual(legacy);
});

it('keeps sign finishes apart from writing and accepts legacy kinds', async () => {
  const guide = await call('get_guide');
  expect(guide.catalogue).toHaveLength(44);
  const content = { text: 'Read me' };
  const { id } = await call('create_thing', { kind: 'sign', look: 'banner', content });
  await play('set_content', { id, content: { text: 'New words' } });
  expect((await call('get_thing', { id })).look).toBe('banner');
  for (const kind of ['poster', 'chalkboard', 'sign']) {
    await play('update_thing', { id, kind });
    expect((await call('get_thing', { id })).content.text).toBe('New words');
  }
  expect((await play('update_thing', { id, look: 'neon' })).look).toBe('neon');
  await call('create_thing', { kind: 'journal', content: { lines: [] } });
});
it('stores timer minutes through both doors and refuses invalid durations', async () => {
  const { id } = await call('create_thing', { kind: 'timer' });
  for (const minutes of [0, 1.5, 1441]) await call('set_content', { id, content: { minutes } }, token, /minutes/);
  await play('set_content', { id, content: { minutes: 12 } });
  expect((await call('get_thing', { id })).content).toEqual({ minutes: 12 });
});
