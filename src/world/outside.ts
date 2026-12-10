// The outside of the house: a yard round it, a front door at the west end of
// the hall, and a sky. A level has it when it writes `outside`, and only then:
// a level without it is the cabin as it always was, with no door to the yard.
//
// Like a room, the yard has a look (`style`), widgets and decor, and a widget's
// `place` is a hint. Its places are seen from the gate, looking at the house.
//
// This file is data only, as style.ts is. The painters are in src/game/textures.ts,
// the drawing in src/game/outside.tsx, and where things go in layout.ts.

import { isObj, oneOf, str, type Obj, type Widget } from '../widgets/kit';
import type { Decor } from './schema';
import { colour, type Style } from './style';

export const GROUNDS = ['grass', 'gravel', 'paving', 'snow', 'sand'] as const;
export const PATHS = ['gravel', 'flagstones', 'boards'] as const;
export const FENCES = ['picket', 'rails', 'hedge', 'stone', 'none'] as const;
/** What the house is clad in, seen from outside. */
export const CLADDING = ['logs', 'siding', 'brick', 'stone', 'plaster'] as const;
export const ROOFS = ['shingles', 'tiles', 'slate', 'tin'] as const;
/** `clock` follows the player's own clock; the others pin the sky. */
export const SKIES = ['clock', 'day', 'dusk', 'night'] as const;

export type GroundName = (typeof GROUNDS)[number];
export type PathName = (typeof PATHS)[number];
export type FenceName = (typeof FENCES)[number];
export type CladdingName = (typeof CLADDING)[number];
export type RoofName = (typeof ROOFS)[number];
export type SkyName = (typeof SKIES)[number];

/**
 * Where in the yard something should go, as seen from the gate looking at the
 * house: `front` is between the gate and the house, `porch` beside the front
 * door under its roof, `gate` by the gate, `path` along it.
 */
export const YARD_PLACES = ['porch', 'gate', 'path', 'front', 'back', 'left', 'right'] as const;
export type YardPlace = (typeof YARD_PLACES)[number];

export type OutsideStyle = {
  ground: GroundName;
  groundColour: string;
  path: PathName;
  pathColour: string;
  fence: FenceName;
  fenceColour: string;
  house: CladdingName;
  houseColour: string;
  roof: RoofName;
  roofColour: string;
  /** Window frames, the porch's posts, the door's frame. */
  trim: string;
  /** What two looks that paint alike are kept by. */
  key: string;
};

export type Outside = {
  style: OutsideStyle;
  sky: SkyName;
  widgets: Widget[];
  /** Where each widget asked to be, by the id it had in the level. Kept apart from `place`, which only knows a room's places. */
  places: Record<string, YardPlace>;
  /** What's only there to be seen, with where each asked to be. */
  decor: YardDecor[];
};

export type YardDecor = { decor: Decor; place?: YardPlace };

const GROUND_COLOUR: Record<GroundName, string> = { grass: '#5d8a3e', gravel: '#9a9082', paving: '#9b968c', snow: '#e8eef2', sand: '#d6c08e' };
const PATH_COLOUR: Record<PathName, string> = { gravel: '#b3a68f', flagstones: '#8f8a80', boards: '#8a6844' };
const FENCE_COLOUR: Record<FenceName, string> = { picket: '#ece6d6', rails: '#7a5634', hedge: '#3f6b35', stone: '#8d877c', none: '#000000' };
const HOUSE_COLOUR: Record<CladdingName, string> = { logs: '#8f5f38', siding: '#d9d2c0', brick: '#96503a', stone: '#8a857a', plaster: '#e6dcc6' };
const ROOF_COLOUR: Record<RoofName, string> = { shingles: '#4a3326', tiles: '#a4553a', slate: '#3f444c', tin: '#7d8a8c' };

/** The house outside takes the hall's walls when the level says nothing: logs stay logs; paper and panels become siding. */
const CLAD_FROM_WALL: Record<Style['wall'], CladdingName> = { logs: 'logs', brick: 'brick', stone: 'stone', plaster: 'plaster', wallpaper: 'siding', panels: 'siding' };

export function resolveOutsideStyle(raw: unknown, hall: Style): OutsideStyle {
  const o = isObj(raw) ? raw : {};
  const c = (k: string) => colour(o[`${k}Colour`] ?? o[`${k}Color`]);
  const ground = oneOf(GROUNDS, o.ground) ?? 'grass';
  const path = oneOf(PATHS, o.path) ?? 'gravel';
  const fence = oneOf(FENCES, o.fence) ?? 'picket';
  const fromHall = CLAD_FROM_WALL[hall.wall];
  const house = oneOf(CLADDING, o.house ?? o.walls) ?? fromHall;
  const roof = oneOf(ROOFS, o.roof) ?? 'shingles';
  const s = {
    ground,
    groundColour: c('ground') ?? GROUND_COLOUR[ground],
    path,
    pathColour: c('path') ?? PATH_COLOUR[path],
    fence,
    fenceColour: c('fence') ?? FENCE_COLOUR[fence],
    house,
    // The hall's own colour when the house is clad as the hall is.
    houseColour: c('house') ?? (house === fromHall && house !== 'siding' ? hall.wallColour : HOUSE_COLOUR[house]),
    roof,
    roofColour: c('roof') ?? ROOF_COLOUR[roof],
    trim: colour(o.trim) ?? '#ece6d6',
  };
  return { ...s, key: Object.values(s).join('|') };
}

/** A widget's place in the yard: one of the yard's own, or what a room would call it. `centre` is the front. */
export function yardPlace(v: unknown): YardPlace | undefined {
  if (v === 'centre' || v === 'center' || v === 'middle') return 'front';
  return oneOf(YARD_PLACES, v);
}

/** Where a widget in the yard asked to be. A widget a gallery became keeps its gallery's place. */
export function askedPlace(outside: Outside, w: Widget): YardPlace | undefined {
  let id = w.id;
  for (;;) {
    const p = outside.places[id];
    if (p) return p;
    const cut = id.lastIndexOf('/');
    if (cut <= 'outside'.length) return undefined;
    id = id.slice(0, cut);
  }
}

/** `outside` from a level, before its widgets are read. Null when the level has none. */
export function readOutside(raw: unknown, hall: Style, warnings: string[]): { style: OutsideStyle; sky: SkyName; def: Obj } | null {
  if (raw === undefined || raw === null || raw === false) return null;
  const o: Obj = isObj(raw) ? raw : {};
  if (!isObj(raw) && raw !== true) warnings.push('`outside` should be an object (`{ "style", "widgets", "decor" }`): the yard is drawn as it comes.');
  const sky = oneOf(SKIES, o.sky) ?? 'clock';
  if (o.sky !== undefined && sky !== o.sky) warnings.push(`The sky "${String(o.sky)}" isn't one the game has (${SKIES.join(', ')}): it follows the clock.`);
  if (o.weather !== undefined && o.weather !== 'clear') warnings.push(`The weather ("${str(o.weather) ?? String(o.weather)}") isn't drawn yet: the sky is clear.`);
  return { style: resolveOutsideStyle(o.style, hall), sky, def: o };
}
