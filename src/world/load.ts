import { listRooms, unwrap, type Ask, type CabaneRoom, type ConversationRow, type FileRow } from '../source/api';
import type { OpCall, Source } from '../source/types';
import { WORLD_VERSION, dedupe, normalizeRoom, normalizeThing, slugify, type Room, type Thing, type World } from './schema';

// Turns a workspace into a world.
//
// Two files, both optional, both the workspace's to keep:
//
//   the index      one per workspace (default /game/world.json): the list of
//                  game rooms, in order. Without it, every Cabane room is a room.
//   a room file    one per Cabane room, `game.json` in the room's own folder:
//                  the things that room adds, and its theme.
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
function standardThings(room: CabaneRoom, files: FileRow[]): Obj[] {
  const has = (name: string) => files.some((f) => f.name === name);
  const folder = room.homeFolder;
  const things: Obj[] = [];
  if (folder && has('ABOUT.md')) things.push({ type: 'note', id: 'charter', label: 'Charter', title: room.name, file: `${folder}/ABOUT.md` });
  things.push({ type: 'chalkboard', id: 'chat', label: 'Room chat', chat: { room: room.slug } });
  things.push({ type: 'notebooks', id: 'conversations', label: 'Conversations', conversations: { room: room.slug } });
  if (folder && has('index.html')) things.push({ type: 'page', id: 'page', label: 'Page', title: `${room.name} page`, path: `${folder}/index.html` });
  return things;
}

function cabaneRoomToRoom(room: CabaneRoom, files: FileRow[], file: unknown | null): Room {
  const own = isObj(file) ? file : {};
  const ownThings = Array.isArray(own.things) ? own.things : [];
  const standard = own.standard === false ? [] : standardThings(room, files);
  // The room's own things come first: the wall you face on walking in is theirs.
  return normalizeRoom({ ...own, things: [...ownThings, ...standard] }, { id: room.slug, name: room.name, cabaneRoom: room.slug });
}

const prettyName = (file: string) =>
  file
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/^\d{4}-\d{2}-\d{2}[-_ ]?/, '')
    .replace(/[-_]+/g, ' ')
    .trim() || file;

/** Replace each gallery with its paintings, and tell each table how many notebooks to hold. */
async function hydrate(source: Source, input: Room[], hall: Thing[], opts: Required<LoadOptions>, warnings: string[]): Promise<{ rooms: Room[]; hall: Thing[] }> {
  const calls: OpCall[] = [];
  const slots: Array<{ thing: Thing; index: number }> = [];
  // The hall is hydrated like a room, then taken back out.
  const HALL = '\u0000hall';
  const rooms: Room[] = [...input, { id: HALL, name: 'Hall', theme: 'cabin', things: hall }];
  for (const room of rooms) {
    for (const thing of room.things) {
      if (thing.type === 'gallery' && thing.folder) {
        slots.push({ thing, index: calls.length });
        calls.push({ op: 'files.list', args: { path: thing.folder, mime: 'image/' } });
      } else if (thing.type === 'notebooks') {
        slots.push({ thing, index: calls.length });
        calls.push({ op: 'conversations.list', args: { roomSlug: thing.conversations.room, limit: thing.conversations.limit ?? 12, summary: false } });
      } else if (thing.type === 'mailbox') {
        slots.push({ thing, index: calls.length });
        calls.push({ op: 'asks.list', args: { state: 'open', limit: 50, ...(thing.target ? { target: thing.target } : {}) } });
      }
    }
  }
  const results = calls.length ? await source.batch(calls) : [];
  const byThing = new Map(slots.map((s) => [s.thing.id, results[s.index]]));

  const out = rooms.map((room) => {
    // A room is as recent as the newest conversation on its tables.
    let activeAt: string | undefined;
    const things = room.things.flatMap((thing): Thing[] => {
      if (thing.type === 'gallery') {
        const listed = unwrap<{ files: FileRow[] }>(byThing.get(thing.id))?.files ?? [];
        if (thing.folder && !listed.length && !thing.images?.length) warnings.push(`The gallery "${thing.label}" found no images in ${thing.folder}.`);
        const images = [
          ...(thing.images ?? []),
          ...[...listed].sort((a, b) => a.name.localeCompare(b.name)).map((f) => ({ image: f.path, title: prettyName(f.name), caption: undefined })),
        ].slice(0, thing.limit ?? opts.galleryLimit);
        return images.map((im, i) => ({
          type: 'painting',
          id: `${thing.id}/${i}`,
          label: im.title ?? `${thing.label} ${i + 1}`,
          image: im.image,
          title: im.title,
          caption: im.caption,
        }));
      }
      if (thing.type === 'notebooks') {
        const convs = unwrap<{ conversations: ConversationRow[] }>(byThing.get(thing.id))?.conversations;
        for (const c of convs ?? []) if (!activeAt || c.updatedAt > activeAt) activeAt = c.updatedAt;
        return [{ ...thing, count: convs?.length }];
      }
      if (thing.type === 'mailbox') {
        return [{ ...thing, count: unwrap<{ asks: Ask[] }>(byThing.get(thing.id))?.asks.length ?? 0 }];
      }
      return [thing];
    });
    return { ...room, things, ...(activeAt ? { activeAt } : {}) };
  });
  const hallRoom = out.pop()!;
  return { rooms: out, hall: hallRoom.things };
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
      rooms.push(cabaneRoomToRoom(x.room, filesOf.get(x.room.slug) ?? [], { ...(isObj(file) ? file : {}), ...overrides }));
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
      rooms.push(normalizeRoom({ ...file, ...overrides }, { id: fallbackId }));
    } else {
      rooms.push(normalizeRoom(x.def, { id: slugify(String(x.def.name ?? `room-${rooms.length + 1}`)) }));
    }
  }

  // The hall holds a mailbox unless the index says what it holds.
  const hallRaw: unknown[] = indexObj && Array.isArray(indexObj.hall) ? indexObj.hall : [{ type: 'mailbox', id: 'mailbox' }];
  const { rooms: hydrated, hall } = await hydrate(source, dedupe(rooms), hallRaw.map((t, i) => normalizeThing(t, 'hall', i)), opts, warnings);
  for (const room of hydrated) {
    for (const t of room.things) {
      if (t.type === 'unknown') warnings.push(`"${room.name}" has a thing of type "${t.originalType}" the game doesn't draw yet: it's a crate.`);
    }
  }

  return {
    version: WORLD_VERSION,
    name: (indexObj && typeof indexObj.name === 'string' && indexObj.name) || source.workspace.name,
    rooms: hydrated,
    hall,
    warnings,
  };
}

/** A string that changes when the world's definition does: what a refresh compares. */
export const fingerprint = (world: World): string => JSON.stringify([world.name, world.rooms, world.hall]);

// Kept for callers that build a thing outside a file (the hall's welcome note).
export { normalizeThing };
