// How a room looks: what its walls, floor and ceiling are made of, in which
// colours, and how it's lit. A level names a preset, and may change any part.
//
// This file is data only. The painters that turn a material's name into a
// picture are in src/game/textures.ts.

export const STYLES = ['cabin', 'study', 'gallery', 'stone', 'workshop', 'parlour'] as const;
export type StyleName = (typeof STYLES)[number];

export const WALLS = ['logs', 'brick', 'stone', 'plaster', 'wallpaper', 'panels'] as const;
export const FLOORS = ['boards', 'parquet', 'flagstones', 'checker', 'concrete', 'carpet'] as const;
export const CEILINGS = ['beams', 'flat'] as const;
export const LIGHTS = ['warm', 'cool', 'bright', 'dim'] as const;
export type WallName = (typeof WALLS)[number];
export type FloorName = (typeof FLOORS)[number];
export type CeilingName = (typeof CEILINGS)[number];
export type LightName = (typeof LIGHTS)[number];

/** A look with nothing left to decide: every part named, every colour a `#rrggbb`. */
export type Style = {
  /** The preset the rest was filled in from. */
  base: StyleName;
  wall: WallName;
  wallColour: string;
  floor: FloorName;
  floorColour: string;
  ceiling: CeilingName;
  ceilingColour: string;
  /** Skirting, panelling and other trim painted on the walls. */
  trim: string;
  /** Woodwork that stands in the room: frames, furniture, door signs. */
  wood: string;
  /** The room's colour on the map, and for small touches. */
  accent: string;
  light: LightName;
  /** The same for two styles that look the same: what the painted surfaces are kept by. */
  key: string;
};

type Preset = Omit<Style, 'base' | 'light' | 'key'>;

export const PRESETS: Record<StyleName, Preset> = {
  cabin: { wall: 'logs', wallColour: '#8f5f38', floor: 'boards', floorColour: '#7a5230', ceiling: 'beams', ceilingColour: '#5a3d26', trim: '#4a3220', wood: '#5a3a20', accent: '#c98b4a' },
  study: { wall: 'wallpaper', wallColour: '#33584a', floor: 'boards', floorColour: '#5c3a24', ceiling: 'flat', ceilingColour: '#d2c8ae', trim: '#5b3a22', wood: '#4a2e1a', accent: '#4f8a72' },
  gallery: { wall: 'plaster', wallColour: '#e9e4d6', floor: 'parquet', floorColour: '#b98d58', ceiling: 'flat', ceilingColour: '#f0ece2', trim: '#8a7a62', wood: '#6e5a3c', accent: '#d8cfb6' },
  stone: { wall: 'stone', wallColour: '#7d7970', floor: 'flagstones', floorColour: '#66625b', ceiling: 'flat', ceilingColour: '#4c4a46', trim: '#55524c', wood: '#4d4034', accent: '#8f8b82' },
  workshop: { wall: 'brick', wallColour: '#96503a', floor: 'concrete', floorColour: '#85827c', ceiling: 'beams', ceilingColour: '#4e4035', trim: '#b8ada0', wood: '#54402c', accent: '#b86a4c' },
  parlour: { wall: 'wallpaper', wallColour: '#6d3340', floor: 'checker', floorColour: '#d9d0b9', ceiling: 'flat', ceilingColour: '#e4dccb', trim: '#e6dcc6', wood: '#5d3b28', accent: '#a4505f' },
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const oneOf = <T extends string>(list: readonly T[], v: unknown): T | undefined => (list as readonly string[]).includes(String(v)) ? (v as T) : undefined;

/** A colour as `#rrggbb`, or nothing when it isn't one. `#rgb` is accepted and widened. */
export function colour(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const s = v.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  return undefined;
}

/** A stable preset for a room that names none, so rooms don't all look alike. */
export function styleNameFor(id: string): StyleName {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return STYLES[(h >>> 0) % STYLES.length]!;
}

/**
 * A style from what a level wrote: a preset's name, or an object that starts
 * from a preset (`base`) and changes parts of it. Anything it can't read falls
 * back to `fallback`, never to an error.
 */
export function resolveStyle(raw: unknown, fallback: StyleName): Style {
  const o = isObj(raw) ? raw : {};
  const base = oneOf(STYLES, typeof raw === 'string' ? raw : (o.base ?? o.preset)) ?? fallback;
  const p = PRESETS[base];
  const s = {
    base,
    wall: oneOf(WALLS, o.wall) ?? p.wall,
    wallColour: colour(o.wallColour ?? o.wallColor) ?? p.wallColour,
    floor: oneOf(FLOORS, o.floor) ?? p.floor,
    floorColour: colour(o.floorColour ?? o.floorColor) ?? p.floorColour,
    ceiling: oneOf(CEILINGS, o.ceiling) ?? p.ceiling,
    ceilingColour: colour(o.ceilingColour ?? o.ceilingColor) ?? p.ceilingColour,
    trim: colour(o.trim) ?? p.trim,
    wood: colour(o.wood) ?? p.wood,
    accent: colour(o.accent) ?? p.accent,
    light: oneOf(LIGHTS, o.light) ?? 'warm',
  };
  // A material changed without a colour keeps the preset's colour for that surface, which suits most pairs.
  const key = [s.wall, s.wallColour, s.floor, s.floorColour, s.ceiling, s.ceilingColour, s.trim].join('|');
  return { ...s, key };
}
