import { resolveSound, sounds, soundChoices } from '../../shared/sounds.mjs';
import { spaces, nearest, epsilon } from '../../shared/space.mjs';
import { randomId } from '../crypto.mjs';
import { entryDate } from '../../shared/dates.mjs';
import { kinds, shapeOf } from '../../shared/kinds.mjs';
import { check, parse, tools, guide, shapes } from './schema.mjs';
import { locate } from './place.mjs';
import { reserve } from './pictures.mjs';

const json = JSON.stringify;
const equal = (a, b) => json(a) === json(b);
const decode = (row) => JSON.parse(row.data);
// Mirror the rooms primary key for ties, including a proposed insert.
const roomOrder = (a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const special = (r) => ['hall', 'yard'].includes(r.kind);
function page(rows, limit, key) {
  const more = rows.length > limit;
  if (more) rows.pop();
  return { more, next: rows.at(-1)?.[key] ?? null };
}

async function validated(db, kind, value) {
  const shape = shapeOf(kind, value);
  check(shape, kind + ' takes no content');
  const data = parse(shapes[shape], value, shape);
  if (kinds[kind].requires?.includes('date')) {
    for (const entry of data.items ?? []) {
      const date = entryDate(entry);
      check(date && (kind === 'timeline' || date.length === 10), kind + ' entry ' + entry.id + ' needs a valid date (YYYY-MM-DD)');
    }
  }
  check(new TextEncoder().encode(json(data)).length <= 49152, 'Shorten content to 48 KiB');
  if (shape === 'pictures' || (shape === 'words' && (data.picture || data.url))) {
    const ids = [];
    for (const item of data.pictures ?? [data]) {
      check(!!item.picture !== !!item.url, 'Give each picture exactly one of picture or url');
      if (item.picture) ids.push(item.picture);
    }
    if (ids.length) {
      const rows = await db.all(
        'SELECT id FROM pictures WHERE @scope AND mime LIKE \'image/%\' AND id IN (SELECT value FROM json_each(?))',
        json(ids),
      );
      check(rows.length === new Set(ids).size, 'Use uploaded picture ids from this world', 404);
    }
  }
  return data;
}

// Reapply a patch to fresh content if another writer committed while
// we were reading. The store still commits each batch and its events together.
export async function operate(...args) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await run(...args);
    } catch (e) {
      if (!e.stale || attempt >= 2) throw e;
    }
  }
}
async function run(db, actor, name, args, origin, now) {
  const def = Object.hasOwn(tools, name) ? tools[name] : null;
  check(def, 'Choose a listed operation', 404);
  const a = parse(def.inputSchema, args);
  if (name === 'get_guide') return guide;
  const w = await db.world();
  check(w, 'World not found', 404);
  if (name === 'start_upload') return reserve(db, origin, now, a.type);
  if (a.sound && a.sound !== 'none' && !Object.hasOwn(sounds, resolveSound(a.sound))) {
    check(await db.first("SELECT id FROM pictures WHERE @scope AND id=? AND mime='audio/mpeg'", a.sound),
      'Use ' + soundChoices);
  }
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
  const read = async (id) => db.first('SELECT data,content FROM things WHERE @scope AND id=?', id);
  if (name === 'get_thing') {
    const row = await read(id);
    check(row, 'Use a thing id from get_world', 404);
    return { ...decode(row), content: JSON.parse(row.content) };
  }
  const changes = [];
  function change(type, target, fields, sql, ...params) {
    changes.push({ event: { type, at: now, actor, ...target, fields }, statement: [sql, params] });
  }
  async function finish(result) {
    await db.commit(w.seq, changes);
    return { ...result, seq: w.seq + changes.length };
  }
  const rooms = (await db.all('SELECT data FROM rooms WHERE @scope')).map(decode).sort(roomOrder);
  const things = (await db.all('SELECT data FROM things WHERE @scope')).map(decode);
  const roomFor = (id) => rooms.find((r) => r.id === id);
  if (name === 'get_world') return { ...w, settings: JSON.parse(w.settings), rooms, things };
  const plan = spaces(rooms);
  // Only placement needs the short text samples. Keep get_world and stored
  // metadata free of content, including during a batch of upserts.
  const samples = new Map();
  if (['create_thing', 'move_thing', 'update_thing', 'upsert_things'].includes(name)) {
    const rows = await db.all("SELECT id, substr(json_extract(content, '$.text'), 1, 512) AS sample, json_array_length(content, '$.items') AS itemCount FROM things WHERE @scope AND content IS NOT NULL");
    for (const row of rows) samples.set(row.id, row);
  }
  const occupied = () => things.map(t => samples.has(t.id) ? { ...t, itemCount:samples.get(t.id).itemCount, content: { text: samples.get(t.id).sample ?? '' } } : t);
  // A pre-existing unsupported piece can stay until its owner lifts it.
  // Don't let a new door or a shorter passage strand another one.
  function checkPlan(next) {
    const after = spaces(next.sort(roomOrder));
    for (const { id, kind, place } of things) {
      const fits = room => {
        const spot = nearest(room, [], kind, place);
        return spot && Math.hypot(spot.x - place.x, spot.y - place.y) <= epsilon;
      };
      if (fits(plan.get(place.room)) && !fits(after.get(place.room))) {
        const spot = nearest(after.get(place.room), things, kind, place, id);
        check(false, 'Move thing ' + id + ' clear of the new wall or doorway first.' + (spot ? ' Try place ' + json(spot) : ''), 409);
      }
    }
  }
  if (name === 'create_room') {
    check(rooms.length < 50, 'Remove an empty room first (50 maximum)');
    const room = { id: randomId(), kind: 'room', style: 'cabin', order: rooms.length, width: 4, depth: 4, note: '', ...a };
    checkPlan([...rooms, room]);
    change('room.created', { room: room.id }, Object.keys(room), 'INSERT INTO rooms VALUES(?,?,?)', w.id, room.id, json(room));
    return finish(room);
  }
  if (['delete_room', 'update_room'].includes(name)) {
    const old = roomFor(id);
    check(old, 'Use a room id from get_world', 404);
    const inside = things.filter((t) => t.place?.room === id);
    if (name === 'delete_room') {
      check(!special(old) && !inside.length, 'Only empty ordinary rooms can be removed');
      checkPlan(rooms.filter(r => r !== old));
      change('room.deleted', { room: id }, [], 'DELETE FROM rooms WHERE world=? AND id=?', w.id, id);
      return finish({ id });
    }
    check(!special(old) || !a.kind, 'Keep the hall and yard kinds');
    const r = { ...old, ...a };
    if (r.width !== old.width || r.depth !== old.depth || r.order !== old.order) checkPlan(rooms.map(row => row === old ? r : row));
    const keys = Object.keys(a).filter((k) => old[k] !== r[k]);
    if (keys.length)
      change('room.updated', { room: id }, keys, 'UPDATE rooms SET data=? WHERE world=? AND id=?', json(r), w.id, id);
    return finish(r);
  }

  function unique(ref, id) {
    check(
      !ref || !things.some((t) => t.id !== id && t.ref === ref),
      'Ref already used in this world. Use upsert_things instead',
      409,
    );
  }
  async function create(item) {
    check(things.length < 400, 'Remove a thing first (400 maximum)');
    const { kind, title = '', flag = false, ref = null, place } = item;
    check(!item.look || kind === 'sign', 'Only a sign takes look');
    check(kind, 'Send kind when creating a new ref');
    unique(ref);
    const content = item.content ? await validated(db, kind, item.content) : null;
    const t = {
      id: randomId(),
      kind,
      ...(item.look ? { look: item.look } : {}),
      title,
      flag,
      ref,
      place: locate(place ? plan.get(place.room) : (plan.get('study') ?? plan.get('hall')), occupied(), kind, place ?? {}),
    };
    things.push(t);
    if (content) samples.set(t.id, {sample:content.text, itemCount:content.items?.length});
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
    samples.set(t.id, {sample:content.text, itemCount:content.items?.length});
    if (json(content) === old.content) return false;
    change(
      'thing.content',
      { thing: t.id },
      ['content'],
      'UPDATE things SET content=? WHERE world=? AND id=?',
      json(content),
      w.id,
      t.id,
    );
    return true;
  }
  if (name === 'upsert_things') {
    const result = { made: [], changed: [], untouched: [] };
    const seen = new Set();
    for (const item of a.things) {
      const { ref } = item;
      check(!seen.has(ref), 'Send each ref once');
      seen.add(ref);
      const t = things.find((t) => t.ref === ref);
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
  if (name === 'update_items') {
    const field = { list: 'items', pages: 'pages', feed: 'lines' }[kinds[old.kind].shape];
    check(field, 'Choose a list, pages or feed thing');
    check(a.items || a.remove, 'Send items to add or change, or remove with ids');
    const row = await read(id);
    check(row, 'Read the world again', 409);
    const stored = JSON.parse(row.content);
    check(!stored?.points, 'Replace the legacy month series with dated items first');
    const entries = stored?.[field] ?? [];
    const removed = new Set(a.remove);
    const byId = new Map(entries.map((entry) => [entry.id, entry]));
    for (const key of removed) byId.delete(key);
    for (const patch of a.items ?? []) {
      check(!removed.has(patch.id), 'Do not change and remove the same id');
      byId.set(patch.id, { ...byId.get(patch.id), ...patch });
    }
    if (!row.content && !byId.size) return finish({ id, changed: false });
    const values = [...byId.values()];
    const value = { [field]: field === 'lines' ? values.slice(-100) : values };
    return finish({ id, changed: await replace(old, value, row) });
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
      unique(a.ref, id);
      Object.assign(t, a);
      check(!a.look || t.kind === 'sign', 'Only a sign takes look');
      if (t.kind !== 'sign') delete t.look;
      const content = JSON.parse((await read(id)).content);
      const shape = shapeOf(old.kind, content);
      // Preserve swaps between empty legacy timers and furniture.
      const emptySwap = !content && [null, 'duration'].includes(shape) && [null, 'duration'].includes(kinds[t.kind].shape);
      check(emptySwap || shapeOf(t.kind, content) === shape, 'Choose another of ' +
        Object.keys(kinds).filter(k => shapeOf(k, content) === shape).join(', '));
      // Only a change of look re-checks stored entries: an old thing with an entry
      // this kind can't date still takes a new title, flag or ref.
      if (content && t.kind !== old.kind && kinds[t.kind].requires) await validated(db, t.kind, content);
      const remount = kinds[old.kind].requires && kinds[t.kind].requires && (old.kind === 'calendar') !== (t.kind === 'calendar');
      check(!remount || a.place, 'Include place when switching between desk and wall dates');
      if (a.place) {
        check(remount,
          'Only include place when switching between desk and wall dates');
        t.place = locate(plan.get(a.place.room), occupied(), t.kind, a.place, id);
      } else if (t.kind !== old.kind) locate(plan.get(t.place.room), occupied(), t.kind, t.place, id);
      break;
    }
    case 'move_thing': {
      t.place = locate(plan.get(a.place.room), occupied(), t.kind, a.place, id);
      type = 'thing.moved';
      break;
    }
    default:
      check(false, 'Unknown operation');
  }
  const fields = Object.keys({ ...old, ...t }).filter((k) => !equal(t[k], old[k]));
  if (fields.length) change(type, { thing: id }, fields, 'UPDATE things SET data=? WHERE world=? AND id=?', json(t), w.id, id);
  return finish(t);
}
