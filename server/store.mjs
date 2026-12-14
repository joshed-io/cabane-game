// Where accounts, games and saved state are kept, written once in SQL over a
// small database interface with two drivers:
//
//   d1(binding)        Cloudflare D1, on the Worker (worker/index.mjs)
//   openSqlite(path)   SQLite in Node (server/sqlite.mjs), for `pnpm start` and the tests
//
// A driver is { first(sql, params), all(sql, params), run(sql, params), batch([[sql, params]]) }.
// The tables are in migrations/, shared by both.
//
// Every game and state query names the user as well as the game, so a game is
// only ever read or changed by the person it belongs to.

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

const GAME_COLUMNS = 'id, name, workspace_id, workspace_name, workspace_url, level_path, token_hint, created_at, updated_at';

export function createStore(db) {
  return {
    db,
    // ---- people
    async createUser({ id, email, password, now }, initial = []) {
      try {
        await db.batch([['INSERT INTO users (id, email, password, created_at) VALUES (?, ?, ?, ?)', [id, email, password, now]], ...initial]);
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
      db.first('SELECT s.user_id AS id, u.email AS email, s.expires_at AS expiresAt FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ? AND s.expires_at > ?', [id, now]),
    extendSession: (id, expiresAt) => db.run('UPDATE sessions SET expires_at = ? WHERE id = ?', [expiresAt, id]),
    deleteSession: (id) => db.run('DELETE FROM sessions WHERE id = ?', [id]),
    /** Housekeeping, done now and then on sign-in: expired sessions and old attempt counts. */
    sweep: (now) =>
      db.batch([
        ['DELETE FROM sessions WHERE expires_at <= ?', [now]],
        ['DELETE FROM attempts WHERE window_start < ?', [now - 86_400_000]],
      ]),

    // ---- games
    listGames: (userId) =>
      db.all(
        `SELECT g.id, g.name, g.workspace_id, g.workspace_name, g.workspace_url, g.level_path, g.token_hint, g.created_at, g.updated_at, s.state, s.saved_at
           FROM games g LEFT JOIN game_state s ON s.game_id = g.id
          WHERE g.user_id = ? ORDER BY COALESCE(s.saved_at, g.updated_at) DESC`,
        [userId],
      ),
    countGames: async (userId) => Number((await db.first('SELECT COUNT(*) AS n FROM games WHERE user_id = ?', [userId]))?.n ?? 0),
    getGame: (userId, gameId) => db.first(`SELECT ${GAME_COLUMNS} FROM games WHERE id = ? AND user_id = ?`, [gameId, userId]),
    /** The game with its sealed token, for the one place that opens it: a request to Cabane. */
    gameWithToken: (userId, gameId) => db.first(`SELECT ${GAME_COLUMNS}, token FROM games WHERE id = ? AND user_id = ?`, [gameId, userId]),
    async createGame(userId, g, now) {
      await db.run(
        'INSERT INTO games (id, user_id, name, workspace_id, workspace_name, workspace_url, level_path, token, token_hint, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [g.id, userId, g.name, g.workspaceId, g.workspaceName, g.workspaceUrl ?? null, g.levelPath, g.token, g.tokenHint, now, now],
      );
    },
    /** Changes only the fields given. False when the game isn't this user's. */
    async updateGame(userId, gameId, patch, now) {
      const cols = { name: 'name', levelPath: 'level_path', token: 'token', tokenHint: 'token_hint', workspaceName: 'workspace_name', workspaceUrl: 'workspace_url' };
      const sets = [];
      const params = [];
      for (const [k, col] of Object.entries(cols)) {
        if (patch[k] !== undefined) {
          sets.push(`${col} = ?`);
          params.push(patch[k]);
        }
      }
      sets.push('updated_at = ?');
      params.push(now, gameId, userId);
      const r = await db.run(`UPDATE games SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`, params);
      return changes(r) > 0;
    },
    async deleteGame(userId, gameId) {
      const owned = await db.first('SELECT id FROM games WHERE id = ? AND user_id = ?', [gameId, userId]);
      if (!owned) return false;
      await db.batch([
        ['DELETE FROM game_state WHERE game_id = ?', [gameId]],
        ['DELETE FROM game_memory WHERE game_id = ?', [gameId]],
        ['DELETE FROM games WHERE id = ? AND user_id = ?', [gameId, userId]],
      ]);
      return true;
    },

    // ---- saved state
    getState: (userId, gameId) =>
      db.first('SELECT s.state, s.saved_at FROM game_state s JOIN games g ON g.id = s.game_id WHERE s.game_id = ? AND g.user_id = ?', [gameId, userId]),
    /** False when the game isn't this user's. */
    async putState(userId, gameId, state, now) {
      const r = await db.run(
        `INSERT INTO game_state (game_id, state, saved_at)
           SELECT id, ?, ? FROM games WHERE id = ? AND user_id = ?
         ON CONFLICT(game_id) DO UPDATE SET state = excluded.state, saved_at = excluded.saved_at`,
        [state, now, gameId, userId],
      );
      return changes(r) > 0;
    },

    // ---- memory: what a game remembers for its player
    /** Every key a game remembers, with its value as stored (JSON text). Empty when the game isn't this user's. */
    listMemory: (userId, gameId) =>
      db.all('SELECT m.key, m.value FROM game_memory m JOIN games g ON g.id = m.game_id WHERE m.game_id = ? AND g.user_id = ? ORDER BY m.updated_at DESC LIMIT 1000', [gameId, userId]),
    countMemory: async (userId, gameId) =>
      Number((await db.first('SELECT COUNT(*) AS n FROM game_memory m JOIN games g ON g.id = m.game_id WHERE m.game_id = ? AND g.user_id = ?', [gameId, userId]))?.n ?? 0),
    hasMemory: async (userId, gameId, key) =>
      Boolean(await db.first('SELECT 1 AS n FROM game_memory m JOIN games g ON g.id = m.game_id WHERE m.game_id = ? AND g.user_id = ? AND m.key = ?', [gameId, userId, key])),
    /** False when the game isn't this user's. */
    async putMemory(userId, gameId, key, value, now) {
      const r = await db.run(
        `INSERT INTO game_memory (game_id, key, value, updated_at)
           SELECT id, ?, ?, ? FROM games WHERE id = ? AND user_id = ?
         ON CONFLICT(game_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        [key, value, now, gameId, userId],
      );
      return changes(r) > 0;
    },
    async deleteMemory(userId, gameId, key) {
      await db.run('DELETE FROM game_memory WHERE key = ? AND game_id IN (SELECT id FROM games WHERE id = ? AND user_id = ?)', [key, gameId, userId]);
    },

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
