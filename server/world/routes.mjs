import { randomId, sha256 } from '../crypto.mjs';
import { ring, configure } from './doorbell.mjs';
import { starter, scope } from './store.mjs';
import { mcp } from './mcp.mjs';
import { operate } from './operations.mjs';
import { picture, reservationOwner } from './pictures.mjs';
import { check, parse, str } from './schema.mjs';

export async function worldRoute(req, url, db, { files, send, waitUntil, cleanState, signedIn, json, readJson, readBody, now }) {
  const { pathname, origin } = url;
  const [, , , world, section, key, extra] = pathname.split('/');
  const image = section === 'pictures' && key && extra === undefined;
  const rpc = pathname === '/mcp';
  const method = req.method;
  const from = req.headers.get('origin');
  check((from === null || from === origin) && req.headers.get('sec-fetch-site') !== 'cross-site', 'Use the same origin', 403);
  if (rpc || (image && req.headers.has('authorization'))) {
    const raw = /^Bearer ([\w-]{43})$/i.exec(req.headers.get('authorization'))?.[1];
    const token =
      raw &&
      (await db.first('SELECT t.world,t.name,t.id,w.owner FROM tokens t JOIN worlds w ON w.id=t.world WHERE hash=?', [await sha256(raw)]));
    if (!token) return json(401, { error: 'Use a valid world bearer token' }, { 'WWW-Authenticate': 'Bearer' });
    check(rpc || world === token.world, 'World not found', 404);
    const scoped = scope(db, token.owner, token.world);
    await db.run('UPDATE tokens SET last_use=? WHERE world IN (SELECT id FROM worlds WHERE owner=? AND id=?) AND id=?', [
      now,
      token.owner,
      token.world,
      token.id,
    ]);
    return rpc ? mcp(req, scoped, token.name, origin, now, json, readBody) : picture(scoped, key, req, now, json, db, files);
  }
  if (image && method === 'PUT') {
    const owner = await reservationOwner(db, world, key, now);
    return picture(scope(db, owner, world), key, req, now, json, db, files);
  }
  const user = await signedIn(req);
  check(user, 'signed_out', 401);
  if (!image && method !== 'GET') check(/^application\/json(?:;|$)/i.test(req.headers.get('content-type')), 'Send application/json', 415);
  if (pathname === '/api/worlds/audio') {
    if (method === 'GET') {
      const row = await db.first('SELECT volume,muted FROM users WHERE id=?', [user.id]);
      return json(200, { volume: row.volume, muted: Boolean(row.muted) });
    }
    check(method === 'PUT', 'Use GET or PUT', 405);
    const { volume, muted } = await readJson(req);
    check(typeof muted === 'boolean' && typeof volume === 'number' && volume >= 0 && volume <= 1, 'Choose mute and volume');
    await db.run('UPDATE users SET volume=?,muted=? WHERE id=?', [volume, Number(muted), user.id]);
    return json(200, { saved: true });
  }
  if (pathname === '/api/worlds') {
    const worlds = await db.all('SELECT id,name,seq FROM worlds WHERE owner=?', [user.id]);
    if (method === 'GET') return json(200, { worlds });
    check(method === 'POST', 'Use GET or POST', 405);
    check(worlds.length < 20, 'World limit reached', 409);
    const name = parse(str(), (await readJson(req)).name, 'name');
    const created = starter(user.id, name, now);
    await db.batch(created.batch);
    return json(201, { id: created.id, name });
  }
  check(world && extra === undefined, 'Unknown route', 404);
  const scoped = scope(db, user.id, world, (seq) => {
    if (!send) return;
    // A failed notification cannot invalidate a committed player edit.
    const delivery = ring(scoped, seq, now, send).catch(() => {});
    if (waitUntil) waitUntil(delivery);
    else return delivery;
  });
  check(await scoped.world(), 'World not found', 404);
  if (section === 'doorbell' && !key) return configure(scoped, method, req, readJson, json);
  if (section === 'things' && !key && method === 'POST') {
    const { ids } = await readJson(req);
    check(Array.isArray(ids) && ids.length <= 16 && ids.every((id) => typeof id === 'string'), 'Use up to 16 thing ids');
    const rows = await scoped.all(
      'SELECT data,content FROM things WHERE @scope AND id IN (SELECT value FROM json_each(?))',
      JSON.stringify(ids),
    );
    return json(
      200,
      rows.map((r) => ({ ...JSON.parse(r.data), content: JSON.parse(r.content) })),
    );
  }
  if (section === 'state' && !key && method === 'PUT') {
    const state = cleanState(await readJson(req));
    await db.run("UPDATE worlds SET settings=json_set(settings,'$.last_place',json(?)) WHERE owner=? AND id=?", [
      JSON.stringify(state),
      user.id,
      world,
    ]);
    return json(200, { state });
  }
  if (section === 'settings' && !key && method === 'PATCH') {
    const { name, time, yard, pixels } = await readJson(req);
    check(['auto', 'day', 'dusk', 'night'].includes(time) && typeof yard === 'boolean', 'Choose daylight and yard');
    check(['smooth', 'sharp', 'retro', 'chunky'].includes(pixels), 'Choose a picture mode');
    const w = await scoped.world();
    const settings = JSON.parse(w.settings);
    parse(str(), name, 'name');
    if (w.name !== name || settings.time !== time || settings.yard !== yard || settings.pixels !== pixels)
      await scoped.commit(w.seq, [
        {
          statement: [
            `UPDATE worlds SET name=?,settings=json_set(settings,'$.time',?,'$.yard',json(?),'$.pixels',?) WHERE owner=? AND id=?`,
            [name, time, JSON.stringify(yard), pixels, user.id, world],
          ],
          event: { type: 'world.updated', at: now, actor: 'player' },
        },
      ]);
    return json(200, { saved: true });
  }
  if (image) return picture(scoped, key, req, now, json, db, files);
  if (section === 'tokens') {
    if (!key && method === 'GET') return json(200, { tokens: await scoped.all('SELECT id,name,last_use FROM tokens WHERE @scope') });
    if (key && method === 'DELETE') {
      check(await scoped.first('DELETE FROM tokens WHERE @scope AND id=? RETURNING id', key), 'Token not found', 404);
      return json(200, { revoked: key });
    }
    check(!key && method === 'POST', 'Use POST to create a token', 405);
    const name = parse(str(60), (await readJson(req)).name, 'name');
    check(/^[a-zA-Z0-9_-]+$/.test(name) && name.toLowerCase() !== 'player', 'Use letters, digits, _ or - and avoid player');
    const id = randomId(),
      token = randomId(32);
    const row = await db.first(
      'INSERT OR IGNORE INTO tokens(world,id,name,hash) SELECT id,?,?,? FROM worlds WHERE owner=? AND id=? AND (SELECT COUNT(*) FROM tokens WHERE world=?)<20 RETURNING id',
      [id, name, await sha256(token), user.id, world, world],
    );
    check(row, 'Choose a distinct name or revoke a token (20 maximum)', 409);
    return json(201, { id, name, token });
  }
  check(section === 'ops' && key && method === 'POST', 'POST to ops/<operation>', 404);
  return json(200, await operate(scoped, 'player', key, await readJson(req, 256 * 1024), origin, now));
}
