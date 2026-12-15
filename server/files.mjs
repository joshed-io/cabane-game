import { randomId } from './crypto.mjs';

// Each attempt gets its own key. Queue it first in case the request dies.
// Publishing in SQL cancels cleanup atomically, even on a lost response.
export async function stage(db, files, body, size) {
  const key = randomId(24);
  await db.run('INSERT INTO file_cleanup VALUES (?,?)', [key, Date.now() + 3600000]);
  await files.put(key, body, size);
  return key;
}

export async function maintain(db, files) {
  for (const { object_key: key } of await db.all('SELECT object_key FROM file_cleanup WHERE due<=? LIMIT 12', [Date.now()])) {
    await files.delete(key);
    await db.run('DELETE FROM file_cleanup WHERE object_key=?', [key]);
  }
  // One blob at a time to bound memory and subrequests on the Worker.
  for (let n = 0; n < 4; n++) {
    const row = await db.first('SELECT world,id,bytes FROM pictures WHERE bytes IS NOT NULL LIMIT 1');
    if (!row) break;
    const bytes = new Uint8Array(row.bytes);
    const key = await stage(db, files, bytes, bytes.length);
    const copy = new Uint8Array(await (await files.get(key)).arrayBuffer());
    if (copy.length !== bytes.length || !copy.every((v, i) => v === bytes[i])) throw Error('File verification failed');
    await db.run('UPDATE pictures SET object_key=?,size=?,bytes=NULL WHERE world=? AND id=? AND bytes IS NOT NULL',
      [key, bytes.length, row.world, row.id]);
  }
}
