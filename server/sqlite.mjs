// The store's driver under Node: SQLite through `node:sqlite` (Node 22.13 or
// later), with the same migrations as D1. Used by `pnpm start` (a file under
// .data/) and by the tests (in memory). Never loaded on Cloudflare.

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const MIGRATIONS = fileURLToPath(new URL('../migrations/', import.meta.url));

export async function openSqlite(path = ':memory:') {
  // Loaded on demand: Node notes it's experimental, once, when it is.
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  db.exec('CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)');
  const done = new Set(db.prepare('SELECT name FROM _migrations').all().map((r) => r.name));
  for (const name of readdirSync(MIGRATIONS).filter((n) => n.endsWith('.sql')).sort()) {
    if (done.has(name)) continue;
    db.exec('BEGIN');
    try {
      db.exec(readFileSync(MIGRATIONS + name, 'utf8'));
      db.prepare('INSERT INTO _migrations (name, applied_at) VALUES (?, ?)').run(name, Date.now());
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
  const plain = (row) => (row ? { ...row } : null);
  return {
    first: async (sql, params = []) => plain(db.prepare(sql).get(...params)),
    all: async (sql, params = []) => db.prepare(sql).all(...params).map(plain),
    run: async (sql, params = []) => db.prepare(sql).run(...params),
    async batch(list) {
      db.exec('BEGIN');
      try {
        const out = list.map(([sql, params = []]) => db.prepare(sql).run(...params));
        db.exec('COMMIT');
        return out;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
    close: () => db.close(),
  };
}
