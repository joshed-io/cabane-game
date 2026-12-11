import { batchWhole, unwrap } from '../source/api';
import type { OpCall, Source } from '../source/types';
import { defOf } from '../widgets/registry';
import { readFrom, rowsCalls, rowsOf, watchOf } from '../widgets/from';
import { isObj, num, type Obj } from '../widgets/kit';
import { INDOOR_ONLY, WORLD_VERSION, dedupe, normalizeDecor, normalizeRoom, normalizeWidget, slugify, widgetList, type Widget, type World } from './schema';
import { readOutside, yardPlace, type Outside, type YardDecor, type YardPlace } from './outside';
import { resolveStyle } from './style';

// Turns a level into a world.
//
// The level is one file (default /game/world.json): the hall, and the rooms in
// order. A room is written inline, or in a file of its own that the level names
// with `{ "file": ... }`. That is everything that exists: no room is found by
// asking Cabane for its rooms, and nothing is put in a room that the level
// didn't put there.
//
// Beyond the level and the files it names, the game reads from Cabane only what
// a widget points at: a folder's images, the mail, a file when it's opened.

export type LoadOptions = {
  /** The level file. */
  worldPath?: string;
};

export const DEFAULTS: Required<LoadOptions> = {
  worldPath: '/game/world.json',
};

function parse(text: string | null, path: string, warnings: string[]): unknown | null {
  if (text === null) return null;
  try {
    return JSON.parse(text);
  } catch (e) {
    warnings.push(`${path} is not valid JSON (${(e as Error).message}), so it was ignored.`);
    return null;
  }
}

async function readMany(source: Source, paths: string[]): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  if (!paths.length) return out;
  // Whole, however long: half a level is not valid JSON, and the cabin would be an empty hall.
  const results = await batchWhole(source, paths.map((path): OpCall => ({ op: 'files.read', args: { path, maxBytes: 23 * 1024 } })));
  paths.forEach((p, i) => out.set(p, unwrap<{ content: string | null }>(results[i])?.content ?? null));
  return out;
}

/** A room file's id when the entry gives none: its name, or its folder's for a `game.json`. */
function idFromPath(path: string): string {
  const parts = path.split('/').filter(Boolean);
  const file = (parts.pop() ?? 'room').replace(/\.json$/i, '');
  return slugify(file === 'game' && parts.length ? parts[parts.length - 1]! : file);
}

/**
 * A list field written as `{ "from": … }` instead of a list is read in here,
 * before the widget is: `"points": { "from": { "file": "/weights.csv" } }`
 * becomes the rows of that file, and the widget reads them as if the level had
 * written them. Every such field in the level is read in one request.
 */
async function readLists(source: Source, lists: unknown[][], warnings: string[], watch: Set<string>): Promise<unknown[][]> {
  type Job = { list: number; index: number; field: string; from: NonNullable<ReturnType<typeof readFrom>>; limit?: number; at: number; n: number };
  const calls: OpCall[] = [];
  const jobs: Job[] = [];
  lists.forEach((widgets, list) =>
    widgets.forEach((w, index) => {
      if (!isObj(w)) return;
      for (const [field, v] of Object.entries(w)) {
        if (field === 'from' || !isObj(v) || v.from === undefined) continue;
        const from = readFrom(v.from);
        if (!from) {
          warnings.push(`"${String(w.label ?? w.title ?? w.id ?? w.type)}" has \`${field}\` from something the game can't read (${String(JSON.stringify(v.from)).slice(0, 80)}).`);
          continue;
        }
        const made = rowsCalls(from);
        jobs.push({ list, index, field, from, limit: num(v.limit), at: calls.length, n: made.length });
        calls.push(...made);
        for (const p of watchOf(from)) watch.add(p);
      }
    }),
  );
  if (!jobs.length) return lists;
  const results = await batchWhole(source, calls);
  const out = lists.map((widgets) => [...widgets]);
  for (const job of jobs) {
    const w = out[job.list]![job.index] as Obj;
    const { rows, problem } = rowsOf(job.from, results.slice(job.at, job.at + job.n));
    if (problem) warnings.push(`"${String(w.label ?? w.title ?? w.id ?? w.type)}": ${problem}`);
    out[job.list]![job.index] = { ...w, [job.field]: job.limit && job.limit > 0 ? rows.slice(0, Math.round(job.limit)) : rows };
  }
  return out;
}

/** Each widget that reads what it points at does so here, all in one request, and is replaced by what it becomes. */
async function hydrate(source: Source, lists: Widget[][], warnings: string[], watch: Set<string>): Promise<Widget[][]> {
  const calls: OpCall[] = [];
  const jobs = new Map<string, { from: number; n: number }>();
  let remembers = false;
  for (const widgets of lists) {
    for (const w of widgets) {
      const h = defOf(w.type)?.hydrate;
      if (!h) continue;
      const made = h.calls(w as never);
      jobs.set(w.id, { from: calls.length, n: made.length });
      calls.push(...made);
      for (const p of h.watch?.(w as never) ?? []) watch.add(p);
      remembers ||= h.remembers === true;
    }
  }
  if (!jobs.size) return lists;
  // A file read for a widget comes back whole: a long results file's newest lines are at its end.
  const [results, memory] = await Promise.all([
    batchWhole(source, calls),
    // What the game remembers is asked for only when a widget here uses it. Without it, the widget goes by the workspace alone.
    remembers && source.recall ? source.recall().catch(() => ({})) : Promise.resolve({}),
  ]);
  const warn = (m: string) => warnings.push(m);
  return lists.map((widgets) =>
    widgets.flatMap((w) => {
      const job = jobs.get(w.id);
      const h = defOf(w.type)?.hydrate;
      return job && h ? h.apply(w as never, results.slice(job.from, job.from + job.n), { warn, memory }) : [w];
    }),
  );
}

export async function loadWorld(source: Source, options: LoadOptions = {}): Promise<World> {
  const opts = { ...DEFAULTS, ...options };
  const warnings: string[] = [];

  const levelText = (await readMany(source, [opts.worldPath])).get(opts.worldPath) ?? null;
  const level = parse(levelText, opts.worldPath, warnings);
  const levelObj = isObj(level) ? level : null;
  if (levelText === null) warnings.push(`There is no level at ${opts.worldPath}: the cabin is an empty hall until one is written there.`);
  else if (!levelObj && level !== null) warnings.push(`${opts.worldPath} holds no level (a level is an object with \`rooms\` and \`hall\`).`);
  const levelState: World['level'] =
    levelText === null
      ? { path: opts.worldPath, state: 'missing' }
      : levelObj
        ? { path: opts.worldPath, state: 'found' }
        : { path: opts.worldPath, state: 'notLevel', why: level === null ? "it isn't valid JSON" : 'it holds JSON that is not a level (a level is an object with `rooms` and `hall`)' };
  if (levelObj && typeof levelObj.version === 'number' && levelObj.version > WORLD_VERSION) {
    warnings.push(`${opts.worldPath} is version ${levelObj.version}; this game reads version ${WORLD_VERSION}, so some of it may be ignored.`);
  }

  // Each entry is a room written inline, or a file to read. Every file is read in one request, then the rooms are built in order.
  type Entry = { kind: 'file'; path: string; extra: Obj; legacy?: string } | { kind: 'inline'; def: Obj };
  const entries: Entry[] = [];
  const raw: unknown[] = levelObj && Array.isArray(levelObj.rooms) ? levelObj.rooms : [];
  for (const e of raw) {
    if (typeof e === 'string') entries.push({ kind: 'file', path: e, extra: {} });
    else if (!isObj(e)) warnings.push('A room entry in the level is neither a path nor an object, so it was skipped.');
    else if (e.cabaneRooms !== undefined) {
      // The first format could ask for every Cabane room. The game no longer reads Cabane's list of rooms.
      warnings.push('The level asks for every Cabane room (`"cabaneRooms"`). The game no longer reads Cabane’s rooms: a room is here because the level writes it, inline or with `{ "file": ... }`.');
    } else if (typeof e.cabaneRoom === 'string') {
      // A Cabane room named by its slug is read as its room file, if it has one, with what the entry says on top.
      const { cabaneRoom, ...extra } = e;
      entries.push({ kind: 'file', path: `/rooms/${cabaneRoom}/game.json`, extra: { id: cabaneRoom, ...extra }, legacy: cabaneRoom });
    } else if (typeof e.file === 'string') {
      const { file, ...extra } = e;
      entries.push({ kind: 'file', path: file, extra });
    } else entries.push({ kind: 'inline', def: e });
  }
  const paths = [...new Set(entries.flatMap((x) => (x.kind === 'file' ? [x.path] : [])))];
  const texts = await readMany(source, paths);

  // Each room as the level wrote it, before anything is read into it.
  type Draft = { def: Obj; fallback: { id: string; name?: string } };
  const drafts: Draft[] = [];
  let standard = false;
  for (const x of entries) {
    let def: Obj;
    let fallbackId: string;
    if (x.kind === 'file') {
      const text = texts.get(x.path) ?? null;
      const file = parse(text, x.path, warnings);
      if (x.legacy) {
        warnings.push(`The level names the Cabane room "${x.legacy}" (\`"cabaneRoom"\`), which the game no longer reads: write \`{ "file": "${x.path}" }\`${text === null ? ', or the room inline' : ''}.`);
        // With no room file, what the entry says is the room, named after the slug.
        if (text === null) {
          drafts.push({ def: x.extra, fallback: { id: x.legacy, name: x.legacy } });
          standard ||= x.extra.standard !== undefined;
          continue;
        }
      } else if (text === null) {
        warnings.push(`The level points at ${x.path}, and there is no file there.`);
        continue;
      }
      if (!isObj(file)) continue;
      def = { ...file, ...x.extra };
      fallbackId = idFromPath(x.path);
    } else {
      def = x.def;
      fallbackId = slugify(String(x.def.name ?? `room-${drafts.length + 1}`));
    }
    standard ||= def.standard !== undefined;
    drafts.push({ def, fallback: { id: fallbackId } });
  }
  if (standard) warnings.push('A room says `"standard"`, which the game no longer reads: a room holds only what the level puts in it.');

  // The hall holds what the level says: a list of widgets, or `{ style, widgets }`.
  const hallDef = levelObj && isObj(levelObj.hall) ? levelObj.hall : null;
  const hallWritten: unknown[] = levelObj && Array.isArray(levelObj.hall) ? levelObj.hall : hallDef ? widgetList(hallDef) : [];
  const hallStyle = resolveStyle(hallDef?.style ?? levelObj?.hallStyle, 'cabin');

  // Outside, when the level has it: its widgets are read like a room's, and keep the place each asked for.
  const out = readOutside(levelObj?.outside, hallStyle, warnings);

  // Files a widget shows, beside the level's own: a change to one is a change to the world.
  const watch = new Set<string>();
  // Lists written as `{ "from": … }` are read in first, so every widget is read as if the level had written its list.
  const [hallRaw = [], outRaw = [], ...roomRaw] = await readLists(source, [hallWritten, out ? widgetList(out.def) : [], ...drafts.map((d) => widgetList(d.def))], warnings, watch);
  const deduped = dedupe(drafts.map((d, i) => normalizeRoom({ ...d.def, things: undefined, widgets: roomRaw[i] }, d.fallback, warnings)));
  const outWidgets = outRaw.map((t, i) => normalizeWidget(t, 'outside', i));
  const places: Record<string, YardPlace> = {};
  outRaw.forEach((t, i) => {
    const asked = isObj(t) ? t.place : undefined;
    const p = yardPlace(asked);
    if (p) places[outWidgets[i]!.id] = p;
    else if (asked !== undefined) warnings.push(`"${outWidgets[i]!.label}" outside asks for the place "${String(asked)}", which the yard doesn't have: it goes where there's room.`);
  });

  const decor: YardDecor[] = [];
  for (const d of out && Array.isArray(out.def.decor) ? out.def.decor : []) {
    const made = normalizeDecor(d);
    if (!made) warnings.push(`The yard lists decor the game doesn't have (${String(JSON.stringify(d)).slice(0, 60)}), so it was left out.`);
    else if (INDOOR_ONLY.includes(made.type)) warnings.push(`The yard asks for a ${made.type}, which only goes in a room: it was left out.`);
    else decor.push({ decor: { type: made.type, colour: made.colour }, place: yardPlace(isObj(d) ? d.place : undefined) });
  }

  const [hall = [], outside = [], ...lists] = await hydrate(source, [hallRaw.map((t, i) => normalizeWidget(t, 'hall', i)), outWidgets, ...deduped.map((r) => r.widgets)], warnings, watch);
  const hydrated = deduped.map((room, i) => ({ ...room, widgets: lists[i]! }));
  const yard: Outside | undefined = out ? { style: out.style, sky: out.sky, widgets: outside, places, decor } : undefined;
  for (const room of [{ name: 'the hall', widgets: hall }, ...(yard ? [{ name: 'the yard', widgets: outside }] : []), ...hydrated]) {
    for (const t of room.widgets) {
      if (t.type === 'unknown') warnings.push(`"${room.name}" has a widget of type "${String(t.originalType)}" the game can't read: it's a crate.`);
    }
  }

  return {
    version: WORLD_VERSION,
    name: (levelObj && typeof levelObj.name === 'string' && levelObj.name) || source.workspace.name,
    rooms: hydrated,
    hall,
    hallStyle,
    // Every file a change to which would change this world, including the ones that don't exist yet.
    sources: [...new Set([opts.worldPath, ...paths, ...watch])],
    warnings,
    levelFound: levelText !== null,
    level: levelState,
    ...(yard ? { outside: yard } : {}),
  };
}

/**
 * A short string that changes when any of a world's level files does: one
 * cheap request, which is what lets a running game look every few seconds.
 * It asks for a single byte of each file and compares what Cabane says the
 * whole file hashes to; a file that isn't there counts as empty.
 */
export async function levelStamp(source: Source, paths: string[]): Promise<string> {
  const results = await source.batch(paths.map((path): OpCall => ({ op: 'files.read', args: { path, maxBytes: 1 } })));
  return results
    .map((r) => {
      if (r.ok) return (r.result as { sha256?: string }).sha256 ?? '?';
      // A read that failed for any reason but "no such file" must not look like a change, or like no change: it's its own state.
      return r.error.kind === 'not_found' ? '-' : `!${r.error.kind}`;
    })
    .join(' ');
}

/** A string that changes when the world's definition does: what a refresh compares. */
export const fingerprint = (world: World): string => JSON.stringify([world.name, world.rooms, world.hall, world.hallStyle.key, world.hallStyle.light, world.outside ?? null]);

// Kept for callers that build a widget outside a file (the hall's welcome note).
export { normalizeWidget };
