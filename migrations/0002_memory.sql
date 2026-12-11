-- What a game remembers for its player: small things that are the game's own
-- and nobody else's business, such as which conversations have been heard.
-- One row per game and key; `value` is a small JSON value. A workspace never
-- holds these: what belongs to the workspace is written there, by the widget
-- that changes it.
CREATE TABLE game_memory (
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (game_id, key)
);
