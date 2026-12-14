-- Independent of games and their workspace credentials.
CREATE TABLE worlds (
 id TEXT PRIMARY KEY,
 owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 name TEXT NOT NULL,
 settings TEXT NOT NULL,
 seq INTEGER NOT NULL DEFAULT 0 CONSTRAINT world_conflict CHECK(seq >= 0)
);
CREATE INDEX worlds_owner ON worlds(owner);
CREATE TABLE rooms (
 world TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
 id TEXT NOT NULL, data TEXT NOT NULL,
 PRIMARY KEY(world,id)
);
CREATE TABLE things (
 world TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
 id TEXT NOT NULL, data TEXT NOT NULL, content TEXT,
 PRIMARY KEY(world,id)
);
CREATE UNIQUE INDEX things_ref ON things(world,json_extract(data,'$.source'),json_extract(data,'$.ref'));
CREATE TABLE marks (
 world TEXT NOT NULL, thing TEXT NOT NULL, id INTEGER NOT NULL,
 data TEXT NOT NULL, carried_at INTEGER,
 PRIMARY KEY(world,id),
 FOREIGN KEY(world,thing) REFERENCES things(world,id) ON DELETE CASCADE
);
CREATE INDEX marks_thing ON marks(world,thing,id);
CREATE TABLE events (
 world TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
 seq INTEGER NOT NULL, data TEXT NOT NULL,
 PRIMARY KEY(world,seq)
);
CREATE TABLE tokens (
 world TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
 id TEXT NOT NULL, name TEXT NOT NULL, hash TEXT NOT NULL UNIQUE,
 last_use INTEGER,
 PRIMARY KEY(world,id), UNIQUE(world,name)
);
CREATE TABLE pictures (
 world TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
 id TEXT NOT NULL, created INTEGER NOT NULL, mime TEXT, bytes BLOB,
 PRIMARY KEY(world,id)
);
