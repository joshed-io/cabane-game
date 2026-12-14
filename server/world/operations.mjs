import { randomId } from '../crypto.mjs';
import { kinds } from '../../shared/kinds.mjs';
import { check, parse, tools, player, guide, shapes, markShapes } from './schema.mjs';
import { locate } from './place.mjs';
import { reserve } from './pictures.mjs';

const json = JSON.stringify;
const equal = (a, b) => json(a) === json(b);
const decode = (row) => JSON.parse(row.data);
const special = (r) => ['hall', 'yard'].includes(r.kind);
const markOut = (r) => ({ ...decode(r), id: r.id, thing: r.thing, carried_at: r.carried_at });
function page(rows, limit, key) {
  const more = rows.length > limit;
  if (more) rows.pop();
  return { more, next: rows.at(-1)?.[key] ?? null };
}

async function validated(db, kind, value) {
  const shape = kinds[kind].shape;
  check(shape, kind + ' takes no content');
  const data = parse(shapes[shape], value, shape);
  check(new TextEncoder().encode(json(data)).length <= 49152, 'Shorten content to 48 KiB');
  if (shape === 'pictures') {
    const ids = [];
    for (const item of data.pictures) {
      check(!!item.picture !== !!item.url, 'Give each picture exactly one of picture or url');
      if (item.picture) ids.push(item.picture);
    }
    if (ids.length) {
      const rows = await db.all(
        'SELECT id FROM pictures WHERE @scope AND bytes IS NOT NULL AND id IN (SELECT value FROM json_each(?))',
        json(ids),
      );
      check(rows.length === new Set(ids).size, 'Use uploaded picture ids from this world', 404);
    }
  }
  return data;
}

export async function operate(db, source, name, args, origin, now) {
  const def = Object.hasOwn(tools, name) ? tools[name] : !source && Object.hasOwn(player, name) ? player[name] : null;
  check(def, 'Choose a listed operation', 404);
  const a = parse(def.inputSchema, args);
  if (name === 'get_guide') return guide;
  const w = await db.world();
  check(w, 'World not found', 404);
  if (name === 'start_upload') return reserve(db, origin, now);
  const { id, after = 0, limit = 50 } = a;
  if (name === 'list_events') {
    const reset = after < w.seq - 1000 || after > w.seq;
    const events = reset
      ? []
      : (
          await db.all(
            'SELECT seq,data FROM events WHERE @scope AND seq>? AND seq<=? ORDER BY seq LIMIT ?',
            after,
            w.seq,
            limit + 1,
          )
        ).map((r) => ({ seq: r.seq, ...decode(r) }));
    return { events, reset, latest: w.seq, ...page(events, limit, 'seq') };
  }
  async function marks(thing) {
    let sql = 'SELECT * FROM marks WHERE @scope AND id>?';
    const params = [after];
    if (thing) {
      sql += ' AND thing=?';
      params.push(thing);
    }
    if (a.pending) sql += ' AND carried_at IS NULL';
    if (a.mine) {
      sql += " AND thing IN (SELECT id FROM things WHERE world=marks.world AND json_extract(data,'$.source')=?)";
      params.push(source);
    }
    const marks = (await db.all(sql + ' ORDER BY id LIMIT ?', ...params, limit + 1)).map(markOut);
    return { marks, ...page(marks, limit, 'id') };
  }
  if (name === 'list_marks') return marks(a.thing);
  const read = async (id) => db.first('SELECT data,content FROM things WHERE @scope AND id=?', id);
  if (name === 'get_thing') {
    const row = await read(id);
    check(row, 'Use a thing id from get_world', 404);
    return { ...decode(row), content: JSON.parse(row.content), ...(await marks(id)) };
  }
  const changes = [];
  function change(type, target, fields, sql, ...params) {
    changes.push({ event: { type, at: now, actor: source || 'player', ...target, fields }, statement: [sql, params] });
  }
  async function finish(result) {
    await db.commit(w.seq, changes);
    return { ...result, seq: w.seq + changes.length };
  }
  if (name === 'mark_carried') {
    const mark = await db.first('SELECT thing,carried_at FROM marks WHERE @scope AND id=?', id);
    check(mark, 'Use a mark id from list_marks', 404);
    if (mark.carried_at === null)
      change(
        'mark.carried',
        { thing: mark.thing, mark: id },
        ['carried_at'],
        'UPDATE marks SET carried_at=? WHERE world=? AND id=?',
        now,
        w.id,
        id,
      );
    return finish({ id });
  }
  const rooms = (await db.all('SELECT data FROM rooms WHERE @scope')).map(decode).sort((a, b) => a.order - b.order);
  const things = (await db.all('SELECT data FROM things WHERE @scope')).map(decode);
  const roomFor = (id) => rooms.find((r) => r.id === id);
  const mine = things.filter((t) => !a.mine || t.source === source);
  if (name === 'get_world') return { ...w, settings: JSON.parse(w.settings), rooms, things: mine };
  if (name === 'list_requests') return { requests: mine.filter((t) => t.requested) };
  if (name === 'create_room') {
    check(rooms.length < 50, 'Remove an empty room first (50 maximum)');
    const room = { id: randomId(), kind: 'room', style: 'cabin', order: rooms.length, width: 4, depth: 4, note: '', ...a };
    change('room.created', { room: room.id }, Object.keys(room), 'INSERT INTO rooms VALUES(?,?,?)', w.id, room.id, json(room));
    return finish(room);
  }
  if (['delete_room', 'update_room', 'set_room_note'].includes(name)) {
    const old = roomFor(id);
    check(old, 'Use a room id from get_world', 404);
    const inside = things.filter((t) => t.place?.room === id);
    if (name === 'delete_room') {
      check(!special(old) && !inside.length, 'Only empty ordinary rooms can be removed');
      change('room.deleted', { room: id }, [], 'DELETE FROM rooms WHERE world=? AND id=?', w.id, id);
      return finish({ id });
    }
    check(!special(old) || !a.kind, 'Keep the hall and yard kinds');
    const r = { ...old, ...a };
    if (r.width !== old.width || r.depth !== old.depth) for (const t of inside) locate(r, [], t.kind, t.place, t.id);
    const keys = Object.keys(a).filter((k) => old[k] !== r[k]);
    if (keys.length)
      change('room.updated', { room: id }, keys, 'UPDATE rooms SET data=? WHERE world=? AND id=?', json(r), w.id, id);
    return finish(r);
  }

  function unique(ref, source, id) {
    check(
      !ref || !things.some((t) => t.id !== id && t.ref === ref && t.source === source),
      'Ref already used by this source. Use sync instead',
      409,
    );
  }
  async function create(item) {
    check(things.length < 400, 'Remove a thing first (400 maximum)');
    const { kind, title = '', flag = false, ref = null, place } = item;
    check(kind, 'Send kind when creating a new ref');
    unique(ref, source);
    const content = item.content ? await validated(db, kind, item.content) : null;
    const t = {
      id: randomId(),
      kind,
      title,
      flag,
      ref,
      source,
      note: '',
      reply: '',
      requested: false,
      content_at: content ? now : null,
      place: locate(place ? roomFor(place.room) : (roomFor('study') ?? roomFor('hall')), things, kind, place ?? {}),
      placed_by: place?.x === undefined ? 'auto' : source ? 'agent' : 'player',
    };
    things.push(t);
    change(
      'thing.created',
      { thing: t.id, room: t.place.room },
      Object.keys(t),
      'INSERT INTO things VALUES(?,?,?,?)',
      w.id,
      t.id,
      json(t),
      content ? json(content) : null,
    );
    return t;
  }
  async function replace(t, value, row) {
    const content = await validated(db, t.kind, value);
    const old = row ?? (await read(t.id));
    check(old, 'Read the world again', 409);
    if (json(content) === old.content) return false;
    change(
      'thing.content',
      { thing: t.id },
      ['content', 'content_at'],
      "UPDATE things SET content=?, data=json_set(data,'$.content_at',?) WHERE world=? AND id=?",
      json(content),
      now,
      w.id,
      t.id,
    );
    return true;
  }
  if (name === 'sync') {
    const result = { made: [], changed: [], untouched: [] };
    const seen = new Set();
    for (const item of a.things) {
      const { ref } = item;
      check(!seen.has(ref), 'Send each ref once');
      seen.add(ref);
      const t = things.find((t) => t.source === source && t.ref === ref);
      if (!t) {
        await create(item);
        result.made.push(ref);
      } else result[(await replace(t, item.content)) ? 'changed' : 'untouched'].push(ref);
    }
    return finish(result);
  }
  if (name === 'create_thing') return finish(await create(a));
  const old = things.find((t) => t.id === id);
  check(old, 'Use a thing id from get_world', 404);
  if (name === 'delete_thing') {
    change('thing.deleted', { thing: id }, [], 'DELETE FROM things WHERE world=? AND id=?', w.id, id);
    return finish({ id });
  }
  if (name === 'add_mark') {
    const value = parse(markShapes[a.type], a.value, a.type);
    if (a.type === 'answer') check(!!value.option !== (value.text !== undefined), 'Send option or text');
    const mark = w.seq + 1;
    change(
      'mark.added',
      { thing: id, mark },
      [a.type],
      'INSERT INTO marks VALUES(?,?,?,?,NULL)',
      w.id,
      id,
      mark,
      json({ type: a.type, value, at: now }),
    );
    return finish({ id: mark });
  }
  if (name === 'set_content' || name === 'add_lines') {
    let value = a.content,
      row;
    if (name === 'add_lines') {
      check(kinds[old.kind].shape === 'feed', 'Choose a feed kind for add_lines');
      row = await read(id);
      check(row, 'Read the world again', 409);
      const lines = JSON.parse(row.content)?.lines ?? [];
      for (const line of a.lines) {
        const prior = lines.find((l) => l.id === line.id);
        check(!prior || equal(prior, line), 'Use a new line id or replace the feed with set_content');
        if (!prior) lines.push(line);
      }
      value = { lines: lines.slice(-100) };
    }
    return finish({ id, changed: await replace(old, value, row) });
  }
  let type = 'thing.updated',
    t = { ...old };
  switch (name) {
    case 'update_thing': {
      unique(a.ref, old.source, id);
      Object.assign(t, a);
      const shape = kinds[old.kind].shape;
      check(
        kinds[t.kind].shape === shape,
        'Choose another of ' +
          Object.keys(kinds)
            .filter((k) => kinds[k].shape === shape)
            .join(', '),
      );
      if (t.kind !== old.kind && t.place) locate(roomFor(t.place.room), things, t.kind, t.place, id);
      break;
    }
    case 'move_thing': {
      check(!!a.place !== !!a.put_away, 'Send place or put_away:true');
      check(!source || old.placed_by !== 'player' || a.force, 'Player placed this. Only override with force:true', 409);
      t.place = a.put_away ? null : locate(roomFor(a.place.room), things, t.kind, a.place, id);
      if (!equal(t.place, old.place)) t.placed_by = source ? 'agent' : 'player';
      type = 'thing.moved';
      break;
    }
    case 'set_note':
      if (a.note !== old.note) {
        t.note = a.note;
        t.requested = !!a.note;
        t.reply = '';
      }
      type = t.requested ? 'request.opened' : 'request.resolved';
      break;
    case 'resolve_request':
      check(old.requested || old.reply === (a.reply ?? ''), 'Only open requests can be resolved');
      t.requested = false;
      t.reply = a.reply ?? '';
      type = 'request.resolved';
      break;
    default:
      check(false, 'Unknown operation');
  }
  const fields = Object.keys(t).filter((k) => !equal(t[k], old[k]));
  if (fields.length) change(type, { thing: id }, fields, 'UPDATE things SET data=? WHERE world=? AND id=?', json(t), w.id, id);
  return finish(t);
}
