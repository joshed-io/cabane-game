import { randomId } from '../crypto.mjs';
import { check } from './schema.mjs';

export function starter(owner, name, now) {
  const id = randomId();
  const settings = { yard: true, time: 'auto', last_place: null };
  const batch = [
    ['INSERT INTO worlds(id,owner,name,settings,seq) VALUES(?,?,?,?,4)', [id, owner, name, JSON.stringify(settings)]],
  ];
  let seq = 0;
  function add(table, data, type) {
    batch.push(['INSERT INTO ' + table + '(world,id,data) VALUES(?,?,?)', [id, data.id, JSON.stringify(data)]]);
    batch.push([
      'INSERT INTO events VALUES(?,?,?)',
      [id, ++seq, JSON.stringify({ actor: 'player', at: now, type, [table === 'rooms' ? 'room' : 'thing']: data.id })],
    ]);
  }
  for (const [order, kind] of ['hall', 'study', 'yard'].entries()) {
    add(
      'rooms',
      {
        id: kind,
        name: kind[0].toUpperCase() + kind.slice(1),
        kind,
        order,
        width: 4,
        depth: 4,
        style: kind === 'study' ? 'study' : 'cabin',
        note: '',
      },
      'room.created',
    );
  }
  const thing = randomId();
  add(
    'things',
    {
      id: thing,
      kind: 'sign',
      title: 'Welcome',
      source: '',
      ref: null,
      flag: false,
      place: { room: 'hall', surface: 'back', x: 4, y: 1.5, size: 1, turn: 0 },
      placed_by: 'auto',
      content_at: now,
      note: '',
      reply: '',
      requested: false,
    },
    'thing.created',
  );
  batch.push(['UPDATE things SET content=? WHERE world=? AND id=?', [JSON.stringify({ text: 'A place to think.' }), id, thing]]);
  return { id, batch };
}

// Both doors authenticate an owner and world before constructing this
// scope. Keep the ownership predicate on reads and the batch guard.
export function scope(db, owner, id) {
  const where = 'world IN (SELECT id FROM worlds WHERE owner=? AND id=?)';
  const first = (sql, ...args) => db.first(sql.replace('@scope', where), [owner, id, ...args]);
  const run = (sql, ...args) => db.run(sql.replace('@scope', where), [owner, id, ...args]);
  const all = (sql, ...args) => db.all(sql.replace('@scope', where), [owner, id, ...args]);
  const world = () => first('SELECT id,name,seq,settings FROM worlds WHERE owner=? AND id=?');
  return {
    first,
    all,
    run,
    world,
    id,
    owner,
    async commit(seq, changes) {
      if (!changes.length) return;
      // A stale read fails the CHECK, rolling back the whole D1/SQLite batch.
      const batch = [
        [
          'UPDATE worlds SET seq=CASE WHEN seq=? THEN ? ELSE -1 END WHERE owner=? AND id=?',
          [seq, seq + changes.length, owner, id],
        ],
      ];
      for (const { statement, event } of changes) {
        batch.push(statement, ['INSERT INTO events VALUES(?,?,?)', [id, ++seq, JSON.stringify(event)]]);
      }
      if (seq > 1000) batch.push(['DELETE FROM events WHERE world=? AND seq<=?', [id, seq - 1000]]);
      try {
        await db.batch(batch);
      } catch (e) {
        if (/world_conflict|seq >= 0/i.test(e.message)) check(false, 'World changed concurrently. Read again and retry', 409);
        throw e;
      }
    },
  };
}
