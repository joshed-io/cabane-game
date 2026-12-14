import { call, operation } from '../account/api';
import type { Snapshot, Thing } from './schema';
type Events = { events: { type: string; thing?: string }[]; reset: boolean; next: number; more: boolean };

// A bounded batch of get_thing reads. Missing rows have been deleted.
async function read(id: string, ids: string[]) {
  const rows = new Map<string, Thing>();
  for (let i = 0; i < ids.length; i += 16) {
    const chunk = await call<Thing[]>('POST', '/api/worlds/' + id + '/things', { ids: ids.slice(i, i + 16) });
    for (const row of chunk) rows.set(row.id, row);
  }
  return rows;
}
export async function snapshot(id: string) {
  const s = await operation<Snapshot>(id, 'get_world');
  const rows = await read(
    id,
    s.things.map((t) => t.id),
  );
  return { ...s, things: [...rows.values()] };
}
export async function follow(s: Snapshot) {
  let after = s.seq;
  const changed = new Set<string>();
  let structure = false;
  for (;;) {
    const page = await operation<Events>(s.id, 'list_events', { after, limit: 100 });
    if (page.reset) return snapshot(s.id);
    for (const event of page.events) {
      if (event.thing) changed.add(event.thing);
      else structure = true;
    }
    if (page.events.length) after = page.next;
    if (!page.more) break;
  }
  if (after === s.seq) return s;
  const meta = structure ? await operation<Snapshot>(s.id, 'get_world') : s;
  const rows = new Map(s.things.map((t) => [t.id, t]));
  const updates = await read(s.id, [...changed]);
  for (const key of changed) {
    const row = updates.get(key);
    if (row) rows.set(key, row);
    else rows.delete(key);
  }
  // Don't skip an event committed between list_events and the follow-up reads.
  return { ...meta, seq: after, things: [...rows.values()] };
}
