// The level format: what a workspace writes, and what the game draws.
//
// Nothing here names a room, a workspace or a subject. A world is a list of
// rooms. A room has a kind (its shape and where things go), a style (how it
// looks), widgets (what can be used) and decor (what is only there to be seen).
// A widget has a `type` the game knows how to draw and how to open. A type the
// game doesn't know still gets a place in the room (a crate), so the data and
// the game can change independently.
//
// docs/world-format.md is the written version of this file.

import { CRATE, RETIRED, defOf } from '../widgets/registry';
import { PLACES, isObj, oneOf, place, str, hex, type Mount, type Obj, type Place, type ResultRow, type Widget } from '../widgets/kit';
import type { Outside } from './outside';
import { resolveStyle, styleNameFor, type Style, type StyleName } from './style';

export const WORLD_VERSION = 2;

/** A room's kind: its shape, where its widgets go, and what furniture comes with it. */
export const KINDS = ['room', 'gallery', 'study'] as const;
export type KindName = (typeof KINDS)[number];

/** The look a kind starts from when the level names no style. `room` has none: it gets one from its id. */
export const KIND_STYLE: Partial<Record<KindName, StyleName>> = { gallery: 'gallery', study: 'study' };

export { PLACES, type Place };

// A widget's own fields, how it's read, drawn and opened, are in its folder
// under src/widgets/. This file knows only what every widget shares.

export type { Widget, WidgetBase, Mount } from '../widgets/kit';

/** A widget of a type the game can't read, or missing a field it needs: a crate that shows what the level said. */
export type CrateBody = { originalType: string; raw: unknown; why?: string };

/** What the game needs to know about a type to place it, with every default filled in. */
export type WidgetSpec = { mount: Mount; span: 1 | 2; sizes: boolean; radius: number; label: string; verb: string; top: (span: 1 | 2) => number };

const DEFAULT_TOP: Record<Mount, number> = { wall: 0.62, floor: 1.6, table: 0.35 };

/** The spec of a type; anything unknown is a crate. */
export function specOf(type: string): WidgetSpec {
  const def = defOf(type) ?? defOf(CRATE)!;
  const top = def.top;
  return {
    mount: def.mount,
    span: def.span ?? 1,
    sizes: def.sizes === true,
    radius: def.radius ?? 0.5,
    label: def.label,
    verb: def.verb,
    top: typeof top === 'function' ? top : () => top ?? DEFAULT_TOP[def.mount],
  };
}

/** How many wall faces a widget asks for. */
export function spanOf(w: Widget): 1 | 2 {
  const spec = specOf(w.type);
  if (spec.mount !== 'wall') return 1;
  if (spec.sizes && w.size) return w.size === 'large' ? 2 : 1;
  return spec.span;
}

/**
 * Why a widget needs looking at, when it does: what the level said, or what the
 * widget says of itself, counting `mine`, what it wrote in this visit. Null when it doesn't.
 */
export function attentionOf(w: Widget, mine?: ResultRow[]): string | true | null {
  if (w.attention) return w.attention;
  const own = defOf(w.type)?.attention?.(w as never, mine);
  return own || null;
}

/** Decor: things a room has for the look of it. Nothing opens when you walk up to one. */
export const DECOR = ['plant', 'rug', 'bench', 'bookshelf', 'window', 'lamp', 'tree', 'hedge', 'flowers', 'rock', 'lamppost'] as const;
export type DecorType = (typeof DECOR)[number];
/** Decor that only grows or stands outside, and decor that only belongs in a room. */
export const OUTDOOR_ONLY: readonly DecorType[] = ['tree', 'hedge', 'flowers', 'rock', 'lamppost'];
export const INDOOR_ONLY: readonly DecorType[] = ['rug', 'bookshelf', 'window'];
export type Decor = {
  type: DecorType;
  place?: Place;
  /** A `#rrggbb` for the part of it that has a colour: a rug's wool, a plant's pot. */
  colour?: string;
};

/** Where each kind of decor goes. */
export const DECOR_MOUNT: Record<DecorType, 'wall' | 'floor' | 'corner' | 'flat'> = {
  plant: 'corner',
  lamp: 'corner',
  rug: 'flat',
  bench: 'floor',
  bookshelf: 'wall',
  window: 'wall',
  // Outside only: the yard places these itself, and a room never gets them.
  tree: 'floor',
  hedge: 'floor',
  flowers: 'floor',
  rock: 'floor',
  lamppost: 'floor',
};

export type Room = {
  id: string;
  name: string;
  kind: KindName;
  style: Style;
  /** False when the level asked for the kind's own furniture to be left out. */
  furnish: boolean;
  widgets: Widget[];
  decor: Decor[];
};

export type World = {
  version: number;
  name: string;
  rooms: Room[];
  /** What hangs in the hall, which belongs to no room. */
  hall: Widget[];
  hallStyle: Style;
  /** The level files this world was read from, whether or not each exists yet: what a running game watches. */
  sources: string[];
  /** What the loader couldn't use, said once in the console and on the map. */
  warnings: string[];
  /** False when there was no level file to read: the cabin is an empty hall. */
  levelFound: boolean;
  /** The level file this world was read from, and what was found there: said in the cabin when it isn't a level (`levelNotice`). */
  level: { path: string; state: 'found' | 'missing' | 'notLevel'; why?: string };
  /** The yard, the front door and the sky. Without it, there is no way out of the hall. */
  outside?: Outside;
};


export function slugify(s: string): string {
  return (
    s
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'room'
  );
}

/**
 * One widget from a file, as the game uses it. Never throws: a widget the game
 * can't read becomes a crate that keeps its raw content, so it still has a place.
 */
export function normalizeWidget(raw: unknown, roomId: string, index: number): Widget {
  const o = isObj(raw) ? raw : {};
  const asked = str(o.type) ?? CRATE;
  const id = `${roomId}/${str(o.id) ?? `${index}-${slugify(asked)}`}`;
  const common = {
    id,
    place: place(o.place),
    size: oneOf(['small', 'large'] as const, o.size),
    attention: o.attention === true ? (true as const) : str(o.attention),
  };
  let why: string | undefined = RETIRED[asked];
  const crate = (): Widget<CrateBody> => ({
    type: CRATE,
    originalType: asked,
    raw,
    why,
    ...common,
    label: str(o.label) ?? str(o.title) ?? (asked === CRATE ? 'Crate' : `Crate (${asked})`),
  });
  const def = defOf(asked);
  if (!def || def.type === CRATE) return crate();
  const body = def.read(o, (reason) => {
    why = reason;
    return null;
  });
  if (!body) return crate();
  const type = body.type ?? def.type;
  const label = str(o.label) ?? str(o.title) ?? body.label ?? defOf(type)?.label ?? def.label;
  return { ...body, type, ...common, label };
}

/** One piece of decor from a file: `"plant"`, or `{ "type": "rug", "colour": "#7a2f2f" }`. Anything else is left out. */
export function normalizeDecor(raw: unknown): Decor | null {
  const o = typeof raw === 'string' ? { type: raw } : isObj(raw) ? raw : {};
  const type = oneOf(DECOR, o.type);
  if (!type) return null;
  return { type, place: place(o.place), colour: hex(o.colour ?? o.color) };
}

/** The widgets a room or a hall lists. `things` is the name the first version of the format used. */
export const widgetList = (o: Obj): unknown[] => (Array.isArray(o.widgets) ? o.widgets : Array.isArray(o.things) ? o.things : []);

/** One room from a file. `fallback` supplies what the file leaves out. */
export function normalizeRoom(raw: unknown, fallback: { id: string; name?: string }, warnings?: string[]): Room {
  const o = isObj(raw) ? raw : {};
  const id = slugify(str(o.id) ?? fallback.id);
  const name = str(o.name) ?? fallback.name ?? id;
  const kind = oneOf(KINDS, o.kind) ?? 'room';
  if (o.kind !== undefined && kind !== o.kind) warnings?.push(`"${name}" asks for the kind "${String(o.kind)}", which the game doesn't have: it's a plain room.`);
  // `theme` is the name the first version of the format used for `style`.
  const style = resolveStyle(o.style ?? o.theme, KIND_STYLE[kind] ?? styleNameFor(id));
  const decor: Decor[] = [];
  for (const d of Array.isArray(o.decor) ? o.decor : []) {
    const made = normalizeDecor(d);
    if (made && OUTDOOR_ONLY.includes(made.type)) warnings?.push(`"${name}" asks for a ${made.type}, which only goes outside: it was left out.`);
    else if (made) decor.push(made);
    else warnings?.push(`"${name}" lists decor the game doesn't have (${String(JSON.stringify(d)).slice(0, 60)}), so it was left out.`);
  }
  return {
    id,
    name,
    kind,
    style,
    furnish: o.furnish !== false,
    widgets: widgetList(o).map((t, i) => normalizeWidget(t, id, i)),
    decor,
  };
}

/** Two rooms can't share an id, and two widgets can't either: later ones get a suffix. */
export function dedupe(rooms: Room[]): Room[] {
  const seenRooms = new Map<string, number>();
  const seenWidgets = new Set<string>();
  return rooms.map((room) => {
    const n = (seenRooms.get(room.id) ?? 0) + 1;
    seenRooms.set(room.id, n);
    const id = n === 1 ? room.id : `${room.id}-${n}`;
    const widgets = room.widgets.map((t) => {
      let tid = n === 1 ? t.id : t.id.replace(`${room.id}/`, `${id}/`);
      while (seenWidgets.has(tid)) tid += '+';
      seenWidgets.add(tid);
      return { ...t, id: tid };
    });
    return { ...room, id, widgets };
  });
}
