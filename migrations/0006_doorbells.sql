-- Separate from settings, which are visible over MCP. Keep the cooldown
-- through disable and key rotation. Reconfiguration skips earlier edits.
CREATE TABLE doorbells (
 world TEXT PRIMARY KEY REFERENCES worlds(id) ON DELETE CASCADE,
 url TEXT, secret TEXT, since_seq INTEGER NOT NULL, last_attempt INTEGER
);
