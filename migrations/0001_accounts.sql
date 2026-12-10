-- Accounts and saved games. Applied on Cloudflare with
--   wrangler d1 migrations apply cabane-game --remote
-- and under Node by server/sqlite.mjs, from this same folder.

-- One person. `password` is `pbkdf2-sha256$rounds$salt$hash` over the key the
-- browser derived from the password (see server/crypto.mjs); never the password.
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- A signed-in browser. `id` is the SHA-256 of the cookie's value.
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);

-- A game: one Cabane workspace, one level file, one token. `token` is sealed
-- with the server's TOKEN_KEY and bound to the game's id; `token_hint` is its
-- last four characters, the only part a browser is ever shown.
CREATE TABLE games (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  workspace_name TEXT NOT NULL,
  workspace_url TEXT,
  level_path TEXT NOT NULL,
  token TEXT NOT NULL,
  token_hint TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX games_user ON games(user_id);

-- Where a game stands: one row per game, a small JSON object (room, position,
-- facing, picture), replaced on each save. A log of actions is a table of its
-- own beside this one, keyed by game, when it comes.
CREATE TABLE game_state (
  game_id TEXT PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,
  state TEXT NOT NULL,
  saved_at INTEGER NOT NULL
);

-- Attempts counted per key (sign-in by address and by email, sign-up by address)
-- in a fixed window.
CREATE TABLE attempts (
  key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL
);
