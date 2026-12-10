import { listRooms, unwrap, type Ask, type CabaneRoom, type ConversationRow, type FileRow } from '../source/api';
import type { OpCall, Source } from '../source/types';
import { WORLD_VERSION, dedupe, normalizeRoom, normalizeWidget, slugify, widgetList, type Room, type Widget, type World } from './schema';
import { resolveStyle } from './style';

// Turns a workspace into a world.
//
// Two files, both optional, both the workspace's to keep:
//
//   the level      one per workspace (default /game/world.json): the rooms, in
//                  order, what each holds, and what hangs in the hall. Without
//                  it, every Cabane room is a room.
//   a room file    one per Cabane room, `game.json` in the room's own folder:
//                  what that room adds, and how it looks. The level can say
//                  the same things about a room, and wins where both do.
//
// A Cabane room with no file still gets a room, with what every room has: its
// charter, its chat, its conversations, and an easel when it has a page.

export type LoadOptions = {
  /** The index file. */
  worldPath?: string;
  /** The room file's name, looked for in each Cabane room's folder. */
  roomFile?: string;
  /** How many paintings one gallery hangs when it doesn't say. */
  galleryLimit?: number;
};

export const DEFAULTS: Required<LoadOptions> = {
  worldPath: '/game/world.json',
  roomFile: 'game.json',
  galleryLimit: 24,
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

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
  const results = await source.batch(paths.map((path): OpCall => ({ op: 'files.read', args: { path, maxBytes: 23 * 1024 } })));
  paths.forEach((p, i) => out.set(p, unwrap<{ content: string | null }>(results[i])?.content ?? null));
  return out;
}

/** What every Cabane room has, whether or not it wrote a room file. */
function standardWidgets(room: CabaneRoom, files: FileRow[]): Obj[] {
  const has = (name: string) => files.some((f) => f.name === name);
  const folder = room.homeFolder;
  const widgets: Obj[] = [];
  if (folder && has('ABOUT.md')) widgets.push({ type: 'note', id: 'charter', label: 'Charter', title: room.name, file: `${folder}/ABOUT.md` });
  widgets.push({ type: 'chalkboard', id: 'chat', label: 'Room chat', chat: { room: room.slug } });
  widgets.push({ type: 'notebooks', id: 'conversations', label: 'Conversations', conversations: { room: room.slug } });
  if (folder && has('index.html')) widgets.push({ type: 'page', id: 'page', label: 'Page', title: `${room.name} page`, path: `${folder}/index.html` });
  return widgets;
}

function cabaneRoomToRoom(room: CabaneRoom, files: FileRow[], file: unknown | null, warnings: string[]): Room {
  const own = isObj(file) ? file : {};
  const standard = own.standard === false ? [] : standardWidgets(room, files);
  // The room's own widgets come first: the wall you face on walking in is theirs.
  return normalizeRoom({ ...own, things: undefined, widgets: [...widgetList(own), ...standard] }, { id: room.slug, name: room.name, cabaneRoom: room.slug }, warnings);
}

const prettyName = (file: string) =>
  file
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/^\d{4}-\d{2}-\d{2}[-_ ]?/, '')
    .replace(/[-_]+/g, ' ')
    .trim() || file;

/** Replace each gallery with its paintings, and tell each table how many notebooks to hold. */
async function hydrate(source: Source, input: Room[], hall: Widget[], opts: Required<LoadOptions>, warnings: string[]): Promise<{ rooms: Room[]; hall: Widget[] }> {
  const calls: OpCall[] = [];
  const slots: Array<{ widget: Widget; index: number }> = [];
  // The hall is hydrated like a room, then taken back out.
  const HALL = '\u0000hall';
  const rooms: Room[] = [...input, { ...normalizeRoom({}, { id: 'hall' }), id: HALL, widgets: hall }];
  for (const room of rooms) {
    for (const widget of room.widgets) {
      if (widget.type === 'gallery' && widget.folder) {
        slots.push({ widget, index: calls.length });
        calls.push({ op: 'files.list', args: { path: widget.folder, mime: 'image/' } });
      } else if (widget.type === 'notebooks') {
        slots.push({ widget, index: calls.length });
        calls.push({ op: 'conversations.list', args: { roomSlug: widget.conversations.room, limit: widget.conversations.limit ?? 12, summary: false } });
      } else if (widget.type === 'documents' && widget.folder) {
        slots.push({ widget, index: calls.length });
        calls.push({ op: 'files.list', args: { path: widget.folder, mime: 'text/' } });
      } else if (widget.type === 'mailbox') {
        slots.push({ widget, index: calls.length });
        calls.push({ op: 'asks.list', args: { state: 'open', limit: 50, ...(widget.target ? { target: widget.target } : {}) } });
      }
    }
  }
  const results = calls.length ? await source.batch(calls) : [];
  const byWidget = new Map(slots.map((s) => [s.widget.id, results[s.index]]));

  const out = rooms.map((room) => {
    // A room is as recent as the newest conversation on its tables.
    let activeAt: string | undefined;
    const widgets = room.widgets.flatMap((widget): Widget[] => {
      if (widget.type === 'gallery') {
        const listed = unwrap<{ files: FileRow[] }>(byWidget.get(widget.id))?.files ?? [];
        if (widget.folder && !listed.length && !widget.images?.length) warnings.push(`The gallery "${widget.label}" found no images in ${widget.folder}.`);
        const images = [
          ...(widget.images ?? []),
          ...[...listed].sort((a, b) => a.name.localeCompare(b.name)).map((f) => ({ image: f.path, title: prettyName(f.name), caption: undefined })),
        ].slice(0, widget.limit ?? opts.galleryLimit);
        return images.map((im, i) => ({
          type: 'painting',
          place: widget.place,
          size: widget.size,
          id: `${widget.id}/${i}`,
          label: im.title ?? `${widget.label} ${i + 1}`,
          image: im.image,
          title: im.title,
          caption: im.caption,
        }));
      }
      if (widget.type === 'notebooks') {
        const convs = unwrap<{ conversations: ConversationRow[] }>(byWidget.get(widget.id))?.conversations;
        for (const c of convs ?? []) if (!activeAt || c.updatedAt > activeAt) activeAt = c.updatedAt;
        return [{ ...widget, count: convs?.length }];
      }
      if (widget.type === 'documents') {
        const listed = unwrap<{ files: FileRow[] }>(byWidget.get(widget.id))?.files ?? [];
        const limit = widget.limit ?? 12;
        return [{ ...widget, count: Math.min(limit, (widget.files?.length ?? 0) + listed.length) }];
      }
      if (widget.type === 'mailbox') {
        return [{ ...widget, count: unwrap<{ asks: Ask[] }>(byWidget.get(widget.id))?.asks.length ?? 0 }];
      }
      return [widget];
    });
    return { ...room, widgets, ...(activeAt ? { activeAt } : {}) };
  });
  const hallRoom = out.pop()!;
  return { rooms: out, hall: hallRoom.widgets };
}

export async function loadWorld(source: Source, options: LoadOptions = {}): Promise<World> {
  const opts = { ...DEFAULTS, ...options };
  const warnings: string[] = [];

  const [cabaneRooms, indexText] = await Promise.all([
    listRooms(source),
    readMany(source, [opts.worldPath]).then((m) => m.get(opts.worldPath) ?? null),
  ]);
  const index = parse(indexText, opts.worldPath, warnings);
  const indexObj = isObj(index) ? index : null;
  if (indexObj && typeof indexObj.version === 'number' && indexObj.version > WORLD_VERSION) {
    warnings.push(`${opts.worldPath} is version ${indexObj.version}; this game reads version ${WORLD_VERSION}, so some of it may be ignored.`);
  }

  // What each Cabane room's folder holds, in one request, then its room file.
  const withFolder = cabaneRooms.filter((r) => r.homeFolder);
  const listings = await source.batch(withFolder.map((r): OpCall => ({ op: 'files.list', args: { path: r.homeFolder! } })));
  const filesOf = new Map<string, FileRow[]>(withFolder.map((r, i) => [r.slug, unwrap<{ files: FileRow[] }>(listings[i])?.files ?? []]));
  const roomFilePath = (r: CabaneRoom) => (filesOf.get(r.slug)?.some((f) => f.name === opts.roomFile) ? `${r.homeFolder}/${opts.roomFile}` : null);

  const bySlug = new Map(cabaneRooms.map((r) => [r.slug, r]));
  const entries: unknown[] = indexObj && Array.isArray(indexObj.rooms) ? indexObj.rooms : [{ cabaneRooms: '*' }];

  // Collect every file the entries need, read them together, then build in order.
  const named = new Set<string>();
  for (const e of entries) if (isObj(e) && typeof e.cabaneRoom === 'string') named.add(e.cabaneRoom);
  const wanted = new Set<string>();
  const expanded: Array<{ kind: 'cabane'; room: CabaneRoom; extra: Obj } | { kind: 'file'; path: string; extra: Obj } | { kind: 'inline'; def: Obj }> = [];
  for (const e of entries) {
    if (typeof e === 'string') {
      expanded.push({ kind: 'file', path: e, extra: {} });
      wanted.add(e);
    } else if (!isObj(e)) {
      warnings.push('A room entry in the index is neither a path nor an object, so it was skipped.');
    } else if (e.cabaneRooms === '*') {
      for (const r of cabaneRooms) if (!named.has(r.slug)) expanded.push({ kind: 'cabane', room: r, extra: {} });
    } else if (typeof e.cabaneRoom === 'string') {
      const r = bySlug.get(e.cabaneRoom);
      if (r) expanded.push({ kind: 'cabane', room: r, extra: e });
      else warnings.push(`The index names the Cabane room "${e.cabaneRoom}", which this token can't see.`);
    } else if (typeof e.file === 'string') {
      expanded.push({ kind: 'file', path: e.file, extra: e });
      wanted.add(e.file);
    } else {
      expanded.push({ kind: 'inline', def: e });
    }
  }
  for (const x of expanded) {
    if (x.kind === 'cabane') {
      const p = roomFilePath(x.room);
      if (p) wanted.add(p);
    }
  }
  const texts = await readMany(source, [...wanted]);

  const rooms: Room[] = [];
  for (const x of expanded) {
    if (x.kind === 'cabane') {
      const p = roomFilePath(x.room);
      const file = p ? parse(texts.get(p) ?? null, p, warnings) : null;
      const { cabaneRoom: _c, ...overrides } = x.extra;
      rooms.push(cabaneRoomToRoom(x.room, filesOf.get(x.room.slug) ?? [], { ...(isObj(file) ? file : {}), ...overrides }, warnings));
    } else if (x.kind === 'file') {
      const text = texts.get(x.path) ?? null;
      if (text === null) {
        warnings.push(`The index points at ${x.path}, and there is no file there.`);
        continue;
      }
      const file = parse(text, x.path, warnings);
      if (!isObj(file)) continue;
      const { file: _f, ...overrides } = x.extra;
      const fallbackId = slugify(x.path.split('/').pop()!.replace(/\.json$/i, ''));
      rooms.push(normalizeRoom({ ...file, ...overrides }, { id: fallbackId }, warnings));
    } else {
      rooms.push(normalizeRoom(x.def, { id: slugify(String(x.def.name ?? `room-${rooms.length + 1}`)) }, warnings));
    }
  }

  // The hall holds a mailbox unless the level says what it holds: a list of widgets, or `{ style, widgets }`.
  const hallDef = indexObj && isObj(indexObj.hall) ? indexObj.hall : null;
  const listed = indexObj && Array.isArray(indexObj.hall) ? indexObj.hall : hallDef && (Array.isArray(hallDef.widgets) || Array.isArray(hallDef.things)) ? widgetList(hallDef) : null;
  const hallRaw: unknown[] = listed ?? [{ type: 'mailbox', id: 'mailbox' }];
  const { rooms: hydrated, hall } = await hydrate(source, dedupe(rooms), hallRaw.map((t, i) => normalizeWidget(t, 'hall', i)), opts, warnings);
  for (const room of hydrated) {
    for (const t of room.widgets) {
      if (t.type === 'unknown') warnings.push(`"${room.name}" has a widget of type "${t.originalType}" the game doesn't draw yet: it's a crate.`);
    }
  }

  return {
    version: WORLD_VERSION,
    name: (indexObj && typeof indexObj.name === 'string' && indexObj.name) || source.workspace.name,
    rooms: hydrated,
    hall,
    hallStyle: resolveStyle(hallDef?.style ?? indexObj?.hallStyle, 'cabin'),
    // Every file a change to which would change this world, including the ones that don't exist yet.
    sources: [...new Set([opts.worldPath, ...withFolder.map((r) => `${r.homeFolder}/${opts.roomFile}`), ...wanted])],
    warnings,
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
export const fingerprint = (world: World): string => JSON.stringify([world.name, world.rooms, world.hall, world.hallStyle.key, world.hallStyle.light]);

// Kept for callers that build a widget outside a file (the hall's welcome note).
export { normalizeWidget };
