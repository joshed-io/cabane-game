import { randomId } from '../crypto.mjs';
import { check } from './schema.mjs';

export async function configure(db, method, req, readJson, json) {
  if (method === 'GET') {
    const row = await db.first('SELECT url FROM doorbells WHERE @scope');
    return json(200, { url: row?.url ?? '' });
  }
  if (method === 'DELETE') {
    await db.run('UPDATE doorbells SET url=NULL,secret=NULL WHERE @scope');
    return json(200, { url: '' });
  }
  check(method === 'PUT', 'Use GET, PUT or DELETE', 405);
  const { url } = await readJson(req);
  const target = typeof url === 'string' && url.length <= 2048 && URL.canParse(url) && new URL(url);
  const host = target && target.hostname;
  check(
    target &&
      target.protocol === 'https:' &&
      !target.port &&
      !target.username &&
      !target.password &&
      !target.hash &&
      /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host) &&
      !/(^|\.)(localhost|local|internal)$/i.test(host),
    'Use a public HTTPS hostname on port 443 without credentials or a fragment',
  );
  const secret = randomId(32);
  await db.run(
    `WITH owned AS (SELECT id,seq FROM worlds WHERE owner=? AND id=?)
     INSERT INTO doorbells(world,since_seq,url,secret)
     SELECT id,seq,?,? FROM owned WHERE true
     ON CONFLICT(world) DO UPDATE SET since_seq=excluded.since_seq,url=excluded.url,secret=excluded.secret`,
    target.href,
    secret,
  );
  return json(200, { url: target.href, secret });
}

// Claim before sending, including on failure. Competing instances cannot
// both win. The payload uses the current high water mark at claim time.
export async function ring(db, seq, now, send) {
  const row = await db.first(
    `WITH owned AS (SELECT id FROM worlds WHERE owner=? AND id=?)
     UPDATE doorbells SET last_attempt=?
     WHERE world IN owned
       AND secret IS NOT NULL AND since_seq<? AND (last_attempt IS NULL OR last_attempt<=?)
     RETURNING url,secret,(SELECT seq FROM worlds WHERE id=?) AS seq`,
    now,
    seq,
    now - 300_000,
    db.id,
  );
  if (!row) return;
  const body = JSON.stringify({ world: db.id, seq: row.seq });
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(row.secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(body)));
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  await send(row.url, {
    method: 'POST',
    body,
    signal: AbortSignal.timeout(5000),
    redirect: 'error',
    headers: { 'Content-Type': 'application/json', 'X-Cabanon-Signature': 'sha256=' + hex },
  });
}
