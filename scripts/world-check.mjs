// One throwaway account. Keep both cookie and bearer in this process only.
// See docs/mcp.md for SDK installation and cleanup.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const sdk = createRequire(resolve(process.env.SDK_DIR ?? '.', 'package.json'));
const { Client } = sdk('@modelcontextprotocol/sdk/client/index.js');
const { StreamableHTTPClientTransport } = sdk('@modelcontextprotocol/sdk/client/streamableHttp.js');
const origin = new URL(process.argv[2] ?? 'http://127.0.0.1:8787').origin;
const email = 'world-' + randomUUID() + '@example.invalid';
console.log('Cleanup email', email);
let cookie;
async function session(path, body, method = 'POST') {
  const r = await fetch(origin + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw Error(path + ' returned ' + r.status);
  cookie ??= r.headers.get('set-cookie').split(';')[0];
  return r.json();
}
await session('/api/signup', { email, password: randomBytes(32).toString('base64url') });
const { worlds } = await session('/api/worlds', undefined, 'GET');
const base = '/api/worlds/' + worlds[0].id;
const { id, token } = await session(base + '/tokens', { name: 'garden' });
const headers = { Authorization: 'Bearer ' + token };
const url = new URL('/mcp', origin);
const client = new Client({ name: 'world-check', version: '1.0' });
try {
  await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers } }));
  const { tools } = await client.listTools();
  console.log('Initialized', client.getServerVersion().name, tools.length, 'tools');
  const call = async (name, args = {}) => {
    const result = await client.callTool({ name, arguments: args });
    if (result.isError) throw Error(name + ' failed: ' + result.content[0].text);
    return result.structuredContent;
  };
  const room = await call('create_room', { name: 'Garden' });
  const thing = { kind: 'sign', ref: 'gate', place: { room: room.id }, content: { text: 'Welcome' } };
  const batch = { things: [thing] };
  const made = await call('sync', batch);
  assert.equal((await call('sync', batch)).seq, made.seq);
  const [sign] = (await call('get_world', { mine: true })).things;
  assert.equal(sign.place.room, room.id);
  assert.equal((await call('get_thing', { id: sign.id })).content.text, 'Welcome');
  await session(base + '/ops/set_note', { id: sign.id, note: 'More flowers' });
  assert.equal((await call('list_requests')).requests[0].note, 'More flowers');
  await call('resolve_request', { id: sign.id, reply: 'Ready' });
  const upload = await call('start_upload');
  assert.equal(new URL(upload.url).origin, origin);
  const image = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  );
  const put = await fetch(upload.url, { method: 'PUT', headers: { ...headers, 'Content-Type': 'image/png' }, body: image });
  assert.equal(put.status, 201);
  const get = await fetch(upload.url, { headers });
  assert.equal(get.status, 200);
  assert.ok(image.equals(Buffer.from(await get.arrayBuffer())));
  await call('create_thing', { kind: 'frame', place: { room: room.id }, content: { pictures: [{ picture: upload.picture }] } });
  const events = await call('list_events', { after: made.seq });
  assert.deepEqual(
    events.events.map((e) => e.type),
    ['request.opened', 'request.resolved', 'thing.created'],
  );
  console.log('Room, sync replay, player request, reply, picture round trip and cursor passed');
} finally {
  await client.close();
  await session(base + '/tokens/' + id, {}, 'DELETE');
  assert.equal((await fetch(url, { headers, method: 'POST' })).status, 401);
  await session('/api/signout', {});
  console.log('Revoked and signed out');
}
