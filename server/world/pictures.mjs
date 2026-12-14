import { randomId } from '../crypto.mjs';
import { check } from './schema.mjs';

const MAX = 1_000_000;
const lifetime = 900000;
export async function reserve(db, origin, now) {
  const picture = randomId();
  await db.run('DELETE FROM pictures WHERE @scope AND bytes IS NULL AND created<?', now - lifetime);
  const count = await db.first('SELECT COUNT(*) AS n FROM pictures WHERE @scope');
  check(count.n < 100, 'Picture limit reached (100 per world)', 409);
  await db.run(
    'WITH target AS (SELECT id FROM worlds WHERE owner=? AND id=?) INSERT INTO pictures(world,id,created) SELECT id,?,? FROM target',
    picture,
    now,
  );
  const url = origin + '/api/worlds/' + db.id + '/pictures/' + picture;
  return { picture, url, max_bytes: MAX, expires: now + lifetime };
}
export async function picture(db, id, req, now, json) {
  if (req.method === 'GET') {
    const row = await db.first('SELECT mime,bytes FROM pictures WHERE @scope AND id=?', id);
    check(row?.bytes, 'Picture not found', 404);
    return new Response(new Uint8Array(row.bytes), {
      headers: {
        'Content-Type': row.mime,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      },
    });
  }
  check(req.method === 'PUT', 'Use PUT or GET', 405);
  check(req.body && Number(req.headers.get('content-length') ?? 0) <= MAX, 'Send at most 1 MB', 413);
  const data = new Uint8Array(MAX);
  let size = 0;
  const reader = req.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (size + value.length > MAX) {
      await reader.cancel();
      check(false, 'Send at most 1 MB', 413);
    }
    data.set(value, size);
    size += value.length;
  }
  const head = String.fromCharCode(...data.slice(0, 12));
  const mime = head.startsWith('\x89PNG\r\n\x1a\n')
    ? 'image/png'
    : head.startsWith('\xff\xd8\xff')
      ? 'image/jpeg'
      : /^GIF8[79]a/.test(head)
        ? 'image/gif'
        : head.startsWith('RIFF') && head.endsWith('WEBP')
          ? 'image/webp'
          : null;
  check(mime && mime === req.headers.get('content-type'), 'Send PNG, JPEG, GIF or WebP with matching Content-Type', 415);
  const row = await db.first(
    'WITH target AS (SELECT id,world FROM pictures WHERE @scope AND id=?) UPDATE pictures SET bytes=?,mime=? WHERE (id,world) IN target AND bytes IS NULL AND created>? RETURNING id',
    id,
    data.slice(0, size),
    mime,
    now - lifetime,
  );
  check(row, 'Use a fresh start_upload address from this world', 404);
  return json(201, { picture: id });
}
