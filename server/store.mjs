/** Cloudflare D1 as a driver. */
export function d1(db) {
  const stmt = (sql, params = []) => db.prepare(sql).bind(...params);
  return {
    first: (sql, params) => stmt(sql, params).first(),
    all: async (sql, params) => (await stmt(sql, params).all()).results ?? [],
    run: (sql, params) => stmt(sql, params).run(),
    batch: (list) => db.batch(list.map(([sql, params]) => stmt(sql, params))),
  };
}

export function createStore(db) {
  return {
    db,
    // ---- people
    async createUser({ id, email, password, now }, initial = []) {
      try {
        await db.batch([
          ['INSERT INTO users (id, email, password, created_at) VALUES (?, ?, ?, ?)', [id, email, password, now]],
          ...initial,
        ]);
        return true;
      } catch (e) {
        if (/UNIQUE/i.test(String(e?.message))) return false;
        throw e;
      }
    },
    userByEmail: (email) => db.first('SELECT id, email, password FROM users WHERE email = ?', [email]),

    // ---- sessions
    async createSession({ id, userId, now, expiresAt }) {
      await db.run('INSERT INTO sessions (id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)', [id, userId, now, expiresAt]);
    },
    sessionUser: (id, now) =>
      db.first(
        'SELECT s.user_id AS id, u.email AS email, s.expires_at AS expiresAt FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ? AND s.expires_at > ?',
        [id, now],
      ),
    extendSession: (id, expiresAt) => db.run('UPDATE sessions SET expires_at = ? WHERE id = ?', [expiresAt, id]),
    deleteSession: (id) => db.run('DELETE FROM sessions WHERE id = ?', [id]),
    /** Housekeeping, done now and then on sign-in: expired sessions and old attempt counts. */
    sweep: (now) =>
      db.batch([
        ['DELETE FROM sessions WHERE expires_at <= ?', [now]],
        ['DELETE FROM attempts WHERE window_start < ?', [now - 86_400_000]],
      ]),

    // ---- attempts
    /** Counts one attempt under `key` in a window of `windowMs`; returns the count so far in this window. */
    async attempt(key, windowMs, now) {
      const row = await db.first(
        `INSERT INTO attempts (key, window_start, count) VALUES (?1, ?2, 1)
         ON CONFLICT(key) DO UPDATE SET
           count = CASE WHEN attempts.window_start <= ?3 THEN 1 ELSE attempts.count + 1 END,
           window_start = CASE WHEN attempts.window_start <= ?3 THEN ?2 ELSE attempts.window_start END
         RETURNING count`,
        [key, now, now - windowMs],
      );
      return Number(row?.count ?? 1);
    },
  };
}

/** Rows changed by a write, from either driver. */
function changes(result) {
  return Number(result?.meta?.changes ?? result?.changes ?? 0);
}
