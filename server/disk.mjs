import { mkdirSync, createReadStream } from 'node:fs';
import { writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';

export function disk(folder) {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const path = key => {
    if (!/^[\w-]{32}$/.test(key)) throw Error('Invalid file key');
    return join(folder, key);
  };
  return {
    put: (key, body) => writeFile(path(key), body, { flag: 'wx', mode: 0o600 }),
    get: async key => new Response(Readable.toWeb(createReadStream(path(key)))),
    delete: key => rm(path(key), { force: true }),
  };
}
