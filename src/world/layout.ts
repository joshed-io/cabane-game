import { DECOR_MOUNT, attentionOf, specOf, spanOf, type Decor, type KindName, type Place, type Room, type Widget, type World } from './schema';
import { askedPlace, type Outside, type OutsideStyle, type SkyName, type YardPlace } from './outside';
import type { Style } from './style';

// Turns a world into a floor plan.
//
// The plan is a grid of square cells, each solid or floor, like an early
// first-person game. Everything else is read off that one grid: the walls to
// draw, what the player can't walk through, the top-down map, and where things
// go. A hall runs west to east, with rooms off it to the north and south. The
// hall starts with a foyer: a stretch with no doors, where the hall's own
// widgets hang beside the player as they walk in.
//
// Where things go is a matter of slots. A room's walls are cut into faces, one
// per cell, and its floor into cells; each is a slot. A level says what a room
// holds and may hint where (`place`); the room's kind decides the room's shape
// and the order slots are handed out in; this file fixes the exact spot.
//
// A level with `outside` also gets a yard: the plan above is the house, and the
// grid grows a ring of outside cells round it, wider at the front (west), with
// a front door at the west end of the hall, a porch, and a path to a gate. The
// fence is the grid's edge. A level without it is laid out as it always was.

/** Metres per cell. */
export const CELL = 2;
export const WALL_H = 3.2;
export const DOOR_H = 2.3;
export const EYE_H = 1.6;
export const PLAYER_R = 0.32;
const HALL_W = 2;
/** The top of the house's outer walls, where the roof starts: a little above the ceilings inside. */
export const EAVE_H = WALL_H + 0.4;
/** The underside of the porch roof at its outer edge. */
export const PORCH_H = 2.7;
/** How high on a wall a widget's centre hangs. */
const HANG_Y = 1.55;

/** A table: how many things fit on its top, how far apart, how high its top is, and how much floor it blocks. */
export const TABLE = { places: 3, pitch: 0.48, top: 0.76, w: 1.5, d: 0.8, radius: 0.8 } as const;

const MAX_W = 12;
const MAX_D = 8;
const MIN_FOYER = 3;
const MAX_FOYER = 8;

export type Dir = 'N' | 'S' | 'E' | 'W';

export type Placement = {
  widget: Widget;
  /** Zone the widget is in: a room's index + 1, or 0 for the hall. */
  zone: number;
  /** On a wall, on the floor, or on a table's top (then `y` is the top's height). */
  mount: 'wall' | 'floor' | 'table';
  x: number;
  y: number;
  z: number;
  /** Rotation about the vertical axis. A widget's front faces +z before it's turned. */
  rotY: number;
  /** How many wall faces it was given: a large widget asks for two, and gets one when no two are free side by side. */
  span: 1 | 2;
};

/** A piece of decor, placed. */
export type Prop = {
  key: string;
  decor: Decor;
  zone: number;
  x: number;
  z: number;
  rotY: number;
  /** A rug's size on the floor, in metres. */
  w?: number;
  d?: number;
};

export type RoomPlan = {
  room: Room;
  /** Zone id in `Layout.zone`: the room's index + 1. */
  zone: number;
  side: 'north' | 'south';
  /** Interior, in cells. */
  x0: number;
  z0: number;
  w: number;
  d: number;
  door: { cx: number; cz: number };
  /** Where the room's name hangs: above its door, on the hall side. */
  sign: { x: number; y: number; z: number; rotY: number };
  /** A spot just inside the door, looking in. */
  entry: { x: number; z: number; yaw: number };
};

export type Obstacle = { x: number; z: number; r: number };

/** A table the game put in a room for the things that sit on one. Its front faces the door, like anything on the floor. */
export type Table = { key: string; zone: number; x: number; z: number; rotY: number; places: number };

export type Layout = {
  cols: number;
  rows: number;
  /** 1 where a cell is floor, 0 where it's solid. Index is `cz * cols + cx`. */
  floor: Uint8Array;
  /** -1 solid, 0 the hall, n the room `plans[n - 1]`. Door cells belong to their room. */
  zone: Int16Array;
  /** 1 where a cell is a doorway, with a lower ceiling. */
  door: Uint8Array;
  plans: RoomPlan[];
  placements: Placement[];
  props: Prop[];
  /** Tables, with the things on them among `placements`. */
  tables: Table[];
  obstacles: Obstacle[];
  /** How each zone looks: `styles[0]` is the hall's, `styles[n]` the room `plans[n - 1]`'s. */
  styles: Style[];
  spawn: { x: number; z: number; yaw: number };
  /** Widgets that didn't fit where they belong. */
  dropped: Widget[];
  /** What was moved or left out, in words, for whoever wrote the level. */
  notes: string[];
  /** The hall's cells: from `cx0`, `len` long, and `rows` wide from `cz0`. */
  hall: { cx0: number; cz0: number; len: number; rows: number };
  /** The yard, when the level has `outside`. */
  yard?: Yard;
};

/** What the ground of a yard cell is. */
export const GROUND = { none: 0, grass: 1, path: 2, porch: 3 } as const;

export type Yard = {
  /** The yard's zone: one past the last room. */
  zone: number;
  style: OutsideStyle;
  sky: SkyName;
  /** For each cell, `GROUND`: 0 where it isn't outside. */
  ground: Uint8Array;
  /** The house's rectangle, in cells: `x1` and `z1` are one past its last. */
  house: { x0: number; z0: number; x1: number; z1: number };
  /** The front door's cell: the west end of the hall, in the house's wall. */
  door: { cx: number; cz: number };
  /** The porch, in cells. */
  porch: { x0: number; z0: number; w: number; d: number };
  /** The gate's cell, at the west edge. */
  gate: { cx: number; cz: number };
  /** Where the map puts someone who goes outside: on the path, facing the house. */
  entry: { x: number; z: number; yaw: number };
  /** Lamps the layout adds so the yard isn't dark: one under the porch roof, posts along the path. */
  lamps: Array<{ key: string; x: number; z: number; kind: 'porch' | 'post' }>;
  /** The porch roof's two posts. */
  posts: Array<{ x: number; z: number }>;
  /** Where each widget outside ended up, by its id. */
  placed: Record<string, YardPlace>;
  /** A stand for each wall widget that hangs anywhere but on the house: two legs and a board behind it, keyed by the widget's id. */
  stands: Array<{ key: string; x: number; z: number; rotY: number; span: 1 | 2 }>;
  /** A window on the house's outside for each room, on its side, in line with its door: lit when something in the room needs attention. `cx`, `cz` is the yard cell in front of it. */
  windows: Array<{ zone: number; cx: number; cz: number; x: number; z: number; rotY: number; lit: boolean }>;
  /** The lantern by the front door: lit when anything inside needs attention. */
  lantern: boolean;
};

/** The centre of a cell, in metres. */
export const cellCentre = (c: number) => (c + 0.5) * CELL;

/** A wall face: the cell the player stands in, and which side of it the wall is. Outside, `off` is how far from that side it hangs, and `stand` that it needs one. */
type Face = { cx: number; cz: number; dir: Dir; off?: number; stand?: boolean };
type WallPlace = Place | YardPlace;
type Pose = { x: number; y: number; z: number; rotY: number };

/** A point on a wall face, a little off the wall, and the turn that faces it into the room. */
export function facePose(face: Face, y: number, off = 0.04): Pose {
  const cx = cellCentre(face.cx);
  const cz = cellCentre(face.cz);
  switch (face.dir) {
    case 'N':
      return { x: cx, y, z: face.cz * CELL + off, rotY: 0 };
    case 'S':
      return { x: cx, y, z: (face.cz + 1) * CELL - off, rotY: Math.PI };
    case 'W':
      return { x: face.cx * CELL + off, y, z: cz, rotY: Math.PI / 2 };
    case 'E':
      return { x: (face.cx + 1) * CELL - off, y, z: cz, rotY: -Math.PI / 2 };
  }
}

// ---- slots ---------------------------------------------------------------------
//
// A wall is a row of faces. Handing out a face, or two side by side, is the
// same whether the wall belongs to a room or to the hall.

type Wall = {
  /** Which `place` asks for this wall. */
  place: WallPlace;
  /** One per cell along the wall; null where there is no face (the door). */
  faces: Array<Face | null>;
  taken: boolean[];
  /** The order single faces are handed out in. */
  single: number[];
  /** The order pairs are handed out in: each is the index of the pair's first face. */
  pairs: number[];
};

function wall(place: WallPlace, faces: Array<Face | null>, focus: number, pairFocus = focus): Wall {
  const idx = faces.map((_, i) => i).filter((i) => faces[i]);
  const near = (f: number) => (a: number, b: number) => Math.abs(a - f) - Math.abs(b - f) || a - b;
  return {
    place,
    faces,
    taken: faces.map((f) => !f),
    single: [...idx].sort(near(focus)),
    pairs: idx.filter((i) => faces[i + 1]).sort((a, b) => Math.abs(a + 0.5 - pairFocus) - Math.abs(b + 0.5 - pairFocus) || a - b),
  };
}

type WallPick = { pose: Pose; span: 1 | 2; moved: boolean; wall: WallPlace; faces: Face[] };

/**
 * Hands out wall faces. `order` is the walls in the order a widget with no
 * `place` tries them; `singles` is that same preference face by face.
 */
class WallSlots {
  constructor(
    private readonly walls: Wall[],
    private readonly order: Wall[],
    private readonly singles: Array<[Wall, number]>,
  ) {}

  /** The faces the last pick took. */
  private last: Face[] = [];

  private one(w: Wall, i: number): Pose {
    w.taken[i] = true;
    this.last = [w.faces[i]!];
    return facePose(w.faces[i]!, HANG_Y, w.faces[i]!.off);
  }

  private two(w: Wall, i: number): Pose {
    w.taken[i] = w.taken[i + 1] = true;
    this.last = [w.faces[i]!, w.faces[i + 1]!];
    const a = facePose(w.faces[i]!, HANG_Y, w.faces[i]!.off);
    const b = facePose(w.faces[i + 1]!, HANG_Y, w.faces[i + 1]!.off);
    return { x: (a.x + b.x) / 2, y: a.y, z: (a.z + b.z) / 2, rotY: a.rotY };
  }

  private pairIn(w: Wall): Pose | null {
    const i = w.pairs.find((p) => !w.taken[p] && !w.taken[p + 1]);
    return i === undefined ? null : this.two(w, i);
  }

  private singleIn(w: Wall): Pose | null {
    const i = w.single.find((s) => !w.taken[s]);
    return i === undefined ? null : this.one(w, i);
  }

  take(span: 1 | 2, place?: WallPlace): WallPick | null {
    const asked = place ? this.walls.find((w) => w.place === place) : undefined;
    if (span === 2) {
      const first = asked && this.pairIn(asked);
      if (first) return { pose: first, span: 2, moved: false, wall: asked!.place, faces: this.last };
      for (const w of this.order) {
        const pose = this.pairIn(w);
        if (pose) return { pose, span: 2, moved: Boolean(asked), wall: w.place, faces: this.last };
      }
      // No two faces side by side anywhere: it hangs smaller instead of not at all.
    }
    const first = asked && this.singleIn(asked);
    if (first) return { pose: first, span: 1, moved: span === 2, wall: asked!.place, faces: this.last };
    for (const [w, i] of this.singles) {
      if (!w.taken[i]) return { pose: this.one(w, i), span: 1, moved: Boolean(asked) || span === 2, wall: w.place, faces: this.last };
    }
    return null;
  }

  /** A free face at the door end of a side wall, for furniture that should stay out of the way. */
  takeLast(place: Place): Pose | null {
    const w = this.walls.find((x) => x.place === place);
    if (!w) return null;
    for (let i = w.faces.length - 1; i >= 0; i--) if (!w.taken[i]) return this.one(w, i);
    return null;
  }
}

// ---- rooms -----------------------------------------------------------------------
//
// A room is laid out in its own frame, as seen on walking in: `u` runs from the
// left wall to the right, `v` from the door wall (0) to the back wall.

type Shape = { w: number; d: number; side: 'north' | 'south' };
type Frame = Shape & { x0: number; z0: number; doorU: number };

const doorU = (s: Shape): number => (s.side === 'north' ? Math.floor(s.w / 2) : s.w - 1 - Math.floor(s.w / 2));
const cellOf = (f: Frame, u: number, v: number): { cx: number; cz: number } =>
  f.side === 'north' ? { cx: f.x0 + u, cz: f.z0 + f.d - 1 - v } : { cx: f.x0 + f.w - 1 - u, cz: f.z0 + v };

/** What a kind decides: how big a room may be, and the order its slots are handed out in. */
type Kind = {
  /** Sizes to try, smallest first. */
  sizes: Array<{ w: number; d: number }>;
  /** Walls, in the order a widget with no `place` tries them. */
  walls: Place[];
  /** Walls this kind would sooner grow than use, for widgets that didn't ask for them. */
  spare?: Place[];
  /** How good a floor cell is for a widget with no `place`: lowest first. */
  floorRank: (u: number, v: number, f: Frame) => number;
};

function sizes(minW: number, minD: number, rank: (w: number, d: number) => number): Array<{ w: number; d: number }> {
  const out: Array<{ w: number; d: number }> = [];
  for (let d = minD; d <= MAX_D; d++) for (let w = Math.max(minW, d); w <= MAX_W; w++) out.push({ w, d });
  return out.sort((a, b) => rank(a.w, a.d) - rank(b.w, b.d) || a.w - a.d - (b.w - b.d));
}

const centreRank = (u: number, v: number, f: Frame) => (u - (f.w - 1) / 2) ** 2 + (v - (f.d - 1) / 2) ** 2 + v * 0.001 + u * 0.00001;

const KIND: Record<KindName, Kind> = {
  // The plain room: as small and as square as holds everything, the back wall first.
  room: { sizes: sizes(3, 3, (w, d) => w * d), walls: ['back', 'left', 'right', 'front'], floorRank: centreRank },
  // Long and shallow, so the wall you face on walking in is one long run of pictures; the door wall comes before the short ends.
  gallery: {
    sizes: sizes(4, 3, (w, d) => d * 100 + w),
    walls: ['back', 'front', 'left', 'right'],
    spare: ['left', 'right'],
    // What stands on the floor keeps clear of the door's line of sight.
    floorRank: (u, v, f) => Math.abs(v - Math.round((f.d - 1) / 2)) * 100 + (u === f.doorU ? 50 : Math.abs(u - f.doorU)),
  },
  // Room to stand at things: what's on the floor lines up across the room, facing the door.
  study: {
    sizes: sizes(4, 4, (w, d) => w * d),
    walls: ['back', 'left', 'right', 'front'],
    floorRank: (u, v, f) => Math.abs(v - Math.ceil((f.d - 1) / 2)) * 100 + Math.abs(u - f.doorU),
  },
};

type RoomResult = { placements: Placement[]; props: Prop[]; tables: Table[]; obstacles: Obstacle[]; dropped: Widget[]; lostDecor: number; moved: Widget[]; spilled: number };

type TableGroup = { key: string; place?: Place; members: Widget[]; spot?: { x: number; z: number } | null };

/**
 * Things that sit on a table, grouped onto tables: in the level's order, those
 * that asked for the same place together, up to a table's places each.
 */
function groupOntoTables(roomId: string, widgets: Widget[]): Map<string, TableGroup> {
  const groupOf = new Map<string, TableGroup>();
  const filling = new Map<string, TableGroup>();
  let n = 0;
  for (const w of widgets) {
    if (specOf(w.type).mount !== 'table') continue;
    const k = w.place ?? '';
    let g = filling.get(k);
    if (!g || g.members.length >= TABLE.places) {
      g = { key: `${roomId}/table-${n++}`, place: w.place, members: [] };
      filling.set(k, g);
    }
    g.members.push(w);
    groupOf.set(w.id, g);
  }
  return groupOf;
}

/** Everything a room holds, placed in a room of one shape at one position. */
function furnish(room: Room, f: Frame, zone: number): RoomResult {
  const kind = KIND[room.kind];
  const north = f.side === 'north';
  const face = (u: number, v: number, dir: Dir): Face => ({ ...cellOf(f, u, v), dir });
  const us = Array.from({ length: f.w }, (_, u) => u);
  const vs = Array.from({ length: f.d }, (_, i) => f.d - 1 - i); // from the back of the room towards the door
  const byPlace: Record<string, Wall> = {
    back: wall('back', us.map((u) => face(u, f.d - 1, north ? 'N' : 'S')), f.doorU, (f.w - 1) / 2),
    front: wall('front', us.map((u) => (u === f.doorU ? null : face(u, 0, north ? 'S' : 'N'))), f.doorU),
    left: wall('left', vs.map((v) => face(0, v, north ? 'W' : 'E')), 0, (f.d - 1) / 2),
    right: wall('right', vs.map((v) => face(f.w - 1, v, north ? 'E' : 'W')), 0, (f.d - 1) / 2),
  };
  const order = kind.walls.map((p) => byPlace[p]!);
  // Face by face: each wall in turn, except that the two side walls fill together, left and right in turn.
  const singles: Array<[Wall, number]> = [];
  for (const p of kind.walls) {
    if (p === 'right' && kind.walls.includes('left')) continue;
    if (p === 'left') {
      for (let i = 0; i < f.d; i++) singles.push([byPlace.left!, i], [byPlace.right!, i]);
    } else for (const i of byPlace[p]!.single) singles.push([byPlace[p]!, i]);
  }
  const walls = new WallSlots(Object.values(byPlace), order, singles);

  // Floor cells that touch no wall.
  const cells: Array<{ u: number; v: number; taken: boolean }> = [];
  for (let v = 1; v <= f.d - 2; v++) for (let u = 1; u <= f.w - 2; u++) cells.push({ u, v, taken: false });
  const target: Record<Place, [number, number]> = {
    centre: [(f.w - 1) / 2, (f.d - 1) / 2],
    back: [(f.w - 1) / 2, f.d - 2],
    front: [(f.w - 1) / 2, 1],
    left: [1, (f.d - 1) / 2],
    right: [f.w - 2, (f.d - 1) / 2],
  };
  const takeCell = (place?: Place): { x: number; z: number } | null => {
    // With no place asked for, the cell straight inside the door is the last to be given away: it's the way in.
    const rank = place ? (u: number, v: number) => (u - target[place][0]) ** 2 + (v - target[place][1]) ** 2 : (u: number, v: number) => kind.floorRank(u, v, f) + (u === f.doorU && v === 1 ? 10_000 : 0);
    const best = cells.filter((c) => !c.taken).sort((a, b) => rank(a.u, a.v) - rank(b.u, b.v))[0];
    if (!best) return null;
    best.taken = true;
    const c = cellOf(f, best.u, best.v);
    return { x: cellCentre(c.cx), z: cellCentre(c.cz) };
  };
  /** Something on the floor turns to face the door. */
  const facing = north ? 0 : Math.PI;

  const out: RoomResult = { placements: [], props: [], tables: [], obstacles: [], dropped: [], lostDecor: 0, moved: [], spilled: 0 };
  const tables = groupOntoTables(room.id, room.widgets);
  const put = (widget: Widget): void => {
    const mount = specOf(widget.type).mount;
    if (mount === 'table') {
      // The first thing of a table to be placed puts the table on a floor cell; the rest take their places on its top.
      const g = tables.get(widget.id)!;
      if (g.spot === undefined) {
        g.spot = takeCell(g.place);
        if (g.spot) {
          out.tables.push({ key: g.key, zone, ...g.spot, rotY: facing, places: g.members.length });
          out.obstacles.push({ ...g.spot, r: TABLE.radius });
        }
      }
      if (!g.spot) return void out.dropped.push(widget);
      // Along the table, left to right as seen from the door, centred on it.
      const off = (g.members.indexOf(widget) - (g.members.length - 1) / 2) * TABLE.pitch;
      out.placements.push({ widget, zone, mount: 'table', x: g.spot.x + Math.cos(facing) * off, y: TABLE.top, z: g.spot.z - Math.sin(facing) * off, rotY: facing, span: 1 });
      return;
    }
    if (mount === 'wall') {
      const pick = walls.take(spanOf(widget), widget.place);
      if (!pick) return void out.dropped.push(widget);
      if (pick.moved) out.moved.push(widget);
      if (kind.spare?.includes(pick.wall as Place) && widget.place !== pick.wall) out.spilled++;
      out.placements.push({ widget, zone, mount: 'wall', ...pick.pose, span: pick.span });
    } else {
      const spot = takeCell(widget.place);
      if (!spot) return void out.dropped.push(widget);
      out.placements.push({ widget, zone, mount: 'floor', x: spot.x, y: 0, z: spot.z, rotY: facing, span: 1 });
      out.obstacles.push({ x: spot.x, z: spot.z, r: specOf(widget.type).radius });
    }
  };
  // Widgets that say where they want to be choose first; the rest take what's best of what's left, in the level's order.
  for (const w of room.widgets) if (w.place) put(w);
  for (const w of room.widgets) if (!w.place) put(w);
  // Keep the level's order: it is what a reader of the layout expects.
  const at = new Map(room.widgets.map((w, i) => [w.id, i]));
  out.placements.sort((a, b) => at.get(a.widget.id)! - at.get(b.widget.id)!);

  // Corners, for what stands in one: [u, v] of the corner cell, and which way its corner lies.
  const corners = [
    { place: ['back', 'left'], u: 0, v: f.d - 1, taken: false },
    { place: ['back', 'right'], u: f.w - 1, v: f.d - 1, taken: false },
    { place: ['front', 'left'], u: 0, v: 0, taken: false },
    { place: ['front', 'right'], u: f.w - 1, v: 0, taken: false },
  ];
  const takeCorner = (place?: Place): { x: number; z: number } | null => {
    const c = corners.find((k) => !k.taken && (!place || place === 'centre' || k.place.includes(place)));
    if (!c) return null;
    c.taken = true;
    const cell = cellOf(f, c.u, c.v);
    // Tucked 45 cm from each wall, towards the corner.
    const du = (c.u === 0 ? -1 : 1) * (north ? 1 : -1);
    const dv = (c.v === 0 ? -1 : 1) * (north ? -1 : 1);
    return { x: cellCentre(cell.cx) + du * (CELL / 2 - 0.45), z: cellCentre(cell.cz) + dv * (CELL / 2 - 0.45) };
  };

  let n = 0;
  let rug = false;
  const prop = (decor: Decor, auto = false, at?: { x: number; z: number; rotY?: number }): boolean => {
    const key = `${room.id}/${auto ? 'auto' : 'decor'}-${n++}-${decor.type}`;
    const mount = DECOR_MOUNT[decor.type];
    if (mount === 'flat') {
      if (rug) return false;
      rug = true;
      const centre = cellOf(f, 0, 0);
      const far = cellOf(f, f.w - 1, f.d - 1);
      out.props.push({ key, decor, zone, x: (cellCentre(centre.cx) + cellCentre(far.cx)) / 2, z: (cellCentre(centre.cz) + cellCentre(far.cz)) / 2, rotY: facing, w: Math.min(5, f.w * CELL - 2.6), d: Math.min(3.4, f.d * CELL - 2.6) });
      return true;
    }
    if (mount === 'wall') {
      const pose = at ? null : (walls.take(1, decor.place)?.pose ?? null);
      const p = at ?? pose;
      if (!p) return false;
      out.props.push({ key, decor, zone, x: p.x, z: p.z, rotY: p.rotY ?? 0 });
      // A bookshelf stands out from the wall; a window doesn't.
      if (decor.type === 'bookshelf') out.obstacles.push({ x: p.x + Math.sin(p.rotY ?? 0) * 0.2, z: p.z + Math.cos(p.rotY ?? 0) * 0.2, r: 0.5 });
      return true;
    }
    const spot = at ?? (mount === 'corner' ? takeCorner(decor.place) : takeCell(decor.place));
    if (!spot) return false;
    out.props.push({ key, decor, zone, x: spot.x, z: spot.z, rotY: facing });
    out.obstacles.push({ x: spot.x, z: spot.z, r: mount === 'corner' ? 0.26 : 0.6 });
    return true;
  };
  for (const d of room.decor) if (!prop(d)) out.lostDecor++;

  // What comes with the kind, wherever there's still room for it. It never crowds out what the level asked for.
  if (room.furnish) {
    if (room.kind === 'gallery') {
      const v = Math.round((f.d - 1) / 2);
      for (const c of cells) {
        const off = Math.abs(c.u - f.doorU);
        // One either side of the way in, then every third cell along: the door's own line stays clear.
        if (c.taken || c.v !== v || off < 1 || (off - 1) % 3 !== 0) continue;
        c.taken = true;
        const cell = cellOf(f, c.u, c.v);
        prop({ type: 'bench' }, true, { x: cellCentre(cell.cx), z: cellCentre(cell.cz) });
      }
    }
    if (room.kind === 'study') {
      prop({ type: 'rug' }, true);
      for (const side of ['left', 'right'] as const) {
        const pose = walls.takeLast(side);
        if (pose) prop({ type: 'bookshelf' }, true, pose);
      }
    }
  }
  return out;
}

/** The smallest shape of the room's kind that holds everything where it asked to be. */
function chooseShape(room: Room, side: 'north' | 'south'): { w: number; d: number } {
  const options = KIND[room.kind].sizes;
  let holds: { w: number; d: number } | null = null;
  for (const s of options) {
    const shape = { ...s, side };
    const r = furnish(room, { ...shape, x0: 0, z0: 0, doorU: doorU(shape) }, 0);
    if (r.dropped.length) continue;
    if (!r.moved.length && !r.lostDecor && !r.spilled) return s;
    holds ??= s;
  }
  return holds ?? options.reduce((a, b) => (b.w * b.d > a.w * a.d ? b : a));
}

// ---- the whole plan --------------------------------------------------------------

/** How long a foyer the hall's widgets need: the hall's own two long walls, before the first door. */
function hallWalls(k: number, hallRow: number, hallLen: number, frontDoor: boolean): { slots: WallSlots; ends: Wall[] } {
  const along = Array.from({ length: k }, (_, i) => i + 1);
  // Seen from the spawn, looking east: north is on the left.
  const left = wall('left', along.map((cx) => ({ cx, cz: hallRow, dir: 'N' as Dir })), 1, 1.5);
  const right = wall('right', along.map((cx) => ({ cx, cz: hallRow + HALL_W - 1, dir: 'S' as Dir })), 1, 1.5);
  // The faces a step ahead of the spawn come first, the ones right beside it last.
  for (const w of [left, right]) {
    w.single = [...along.map((_, i) => i).slice(1), 0];
    w.pairs = [...along.map((_, i) => i).slice(1, -1), 0].filter((i) => i + 1 < k);
  }
  const far = wall('back', [0, 1].map((i) => ({ cx: hallLen, cz: hallRow + i, dir: 'E' as Dir })), 0);
  // With a yard, the front door takes the end behind the spawn in the hall's first row.
  const behind = wall('front', [0, 1].map((i) => (frontDoor && i === FRONT_DOOR_LANE ? null : { cx: 1, cz: hallRow + i, dir: 'W' as Dir })), 0);
  const singles: Array<[Wall, number]> = [];
  for (const i of left.single) singles.push([left, i], [right, i]);
  for (const w of [far, behind]) for (const i of w.single) singles.push([w, i]);
  return { slots: new WallSlots([left, right, far, behind], [left, right, far, behind], singles), ends: [far, behind] };
}

function placeHall(widgets: Widget[], k: number, hallRow: number, hallLen: number, frontDoor = false): { placements: Placement[]; dropped: Widget[]; overflow: boolean } {
  const { slots, ends } = hallWalls(k, hallRow, hallLen, frontDoor);
  const placements: Placement[] = [];
  const dropped: Widget[] = [];
  const asksEnd = (w: Widget) => w.place === 'back' || w.place === 'front';
  const put = (widget: Widget) => {
    const pick = specOf(widget.type).mount === 'wall' ? slots.take(spanOf(widget), widget.place === 'centre' ? undefined : widget.place) : null;
    if (!pick) return void dropped.push(widget);
    placements.push({ widget, zone: 0, mount: 'wall', ...pick.pose, span: pick.span });
  };
  for (const w of widgets) if (w.place && w.place !== 'centre') put(w);
  for (const w of widgets) if (!w.place || w.place === 'centre') put(w);
  // The foyer is too short when something that didn't ask for an end wall landed on one.
  const onEnd = ends.reduce((n, w) => n + w.taken.filter((t, i) => t && w.faces[i]).length, 0);
  const overflow = onEnd > widgets.filter(asksEnd).length;
  return { placements, dropped, overflow };
}

export function buildLayout(world: World, hallWidgets: Widget[] = world.hall): Layout {
  const house = buildHouse(world, hallWidgets);
  return world.outside ? withYard(house, world.outside) : house;
}

/** The house alone: the hall and its rooms, on a grid with a solid ring round it. */
function buildHouse(world: World, hallWidgets: Widget[]): Layout {
  const frontDoor = Boolean(world.outside);
  // The foyer is as long as the hall's widgets need.
  let foyer = MIN_FOYER;
  for (; foyer < MAX_FOYER; foyer++) {
    const trial = placeHall(hallWidgets, foyer, 1, 1000, frontDoor);
    if (!trial.dropped.length && !trial.overflow) break;
  }

  // Each room goes to whichever side of the hall is shorter so far.
  type Sized = { room: Room; w: number; d: number; x0: number; side: 'north' | 'south' };
  const cursor = { north: 1 + foyer, south: 1 + foyer };
  const sized: Sized[] = world.rooms.map((room) => {
    const side = cursor.north <= cursor.south ? 'north' : 'south';
    const s = chooseShape(room, side);
    const x0 = cursor[side];
    cursor[side] += s.w + 1;
    return { room, ...s, x0, side };
  });

  const hallLen = Math.max(foyer + 2, cursor.north - 2, cursor.south - 2);
  const cols = hallLen + 2;
  const dn = Math.max(0, ...sized.filter((s) => s.side === 'north').map((s) => s.d));
  const ds = Math.max(0, ...sized.filter((s) => s.side === 'south').map((s) => s.d));
  const hallRow = dn > 0 ? dn + 2 : 1;
  const rows = hallRow + HALL_W + (ds > 0 ? ds + 2 : 1);

  const floor = new Uint8Array(cols * rows);
  const zone = new Int16Array(cols * rows).fill(-1);
  const door = new Uint8Array(cols * rows);
  const set = (cx: number, cz: number, z: number) => {
    floor[cz * cols + cx] = 1;
    zone[cz * cols + cx] = z;
  };
  for (let cz = hallRow; cz < hallRow + HALL_W; cz++) for (let cx = 1; cx <= hallLen; cx++) set(cx, cz, 0);

  const plans: RoomPlan[] = [];
  const placements: Placement[] = [];
  const props: Prop[] = [];
  const tables: Table[] = [];
  const obstacles: Obstacle[] = [];
  const dropped: Widget[] = [];
  const notes: string[] = [];

  sized.forEach((s, index) => {
    const z = index + 1;
    const doorRow = s.side === 'north' ? hallRow - 1 : hallRow + HALL_W;
    const z0 = s.side === 'north' ? doorRow - s.d : doorRow + 1;
    const doorCx = s.x0 + Math.floor(s.w / 2);
    for (let cz = z0; cz < z0 + s.d; cz++) for (let cx = s.x0; cx < s.x0 + s.w; cx++) set(cx, cz, z);
    set(doorCx, doorRow, z);
    door[doorRow * cols + doorCx] = 1;

    const hallFace: Face = s.side === 'north' ? { cx: doorCx, cz: hallRow, dir: 'N' } : { cx: doorCx, cz: hallRow + HALL_W - 1, dir: 'S' };
    const inside = s.side === 'north' ? z0 + s.d - 1 : z0;
    plans.push({
      room: s.room,
      zone: z,
      side: s.side,
      x0: s.x0,
      z0,
      w: s.w,
      d: s.d,
      door: { cx: doorCx, cz: doorRow },
      sign: facePose(hallFace, DOOR_H + (WALL_H - DOOR_H) / 2, 0.03),
      entry: { x: cellCentre(doorCx), z: cellCentre(inside), yaw: s.side === 'north' ? 0 : Math.PI },
    });

    const shape = { w: s.w, d: s.d, side: s.side };
    const r = furnish(s.room, { ...shape, x0: s.x0, z0, doorU: doorU(shape) }, z);
    placements.push(...r.placements);
    props.push(...r.props);
    tables.push(...r.tables);
    obstacles.push(...r.obstacles);
    dropped.push(...r.dropped);
    for (const w of r.moved) notes.push(`"${w.label}" in "${s.room.name}" couldn't go where it asked (${[w.place, spanOf(w) === 2 ? 'two faces wide' : ''].filter(Boolean).join(', ')}), so it went where there was room.`);
    if (r.lostDecor) notes.push(`"${s.room.name}" had no room left for ${r.lostDecor} of its decor.`);
    for (const w of r.dropped) notes.push(`"${w.label}" didn't fit in "${s.room.name}", which is as large as a room gets.`);
  });

  const hall = placeHall(hallWidgets, foyer, hallRow, hallLen, frontDoor);
  placements.push(...hall.placements);
  dropped.push(...hall.dropped);
  for (const w of hall.dropped) notes.push(`"${w.label}" has no place in the hall: ${specOf(w.type).mount !== 'wall' ? 'the hall only has walls to hang things on' : 'its walls are full'}.`);

  return {
    cols,
    rows,
    floor,
    zone,
    door,
    plans,
    placements,
    props,
    tables,
    obstacles,
    styles: [world.hallStyle, ...plans.map((p) => p.room.style)],
    // Just inside the west end of the hall, looking down it (east is -yaw: forward is -z at yaw 0).
    spawn: { x: cellCentre(1), z: (hallRow + HALL_W / 2) * CELL, yaw: -Math.PI / 2 },
    dropped,
    notes,
    hall: { cx0: 1, cz0: hallRow, len: hallLen, rows: HALL_W },
  };
}

// ---- the yard -----------------------------------------------------------------------

/** Which of the hall's two rows the front door opens from: the first, on the north. */
const FRONT_DOOR_LANE = 0;

/** The yard's margins round the house, in cells: the front (west) is where the porch and the path are. It starts this size and grows to fit. */
export const YARD = { front: 6, side: 3, back: 3 } as const;
const YARD_MAX = { front: 12, side: 8, back: 8 } as const;
type Margins = { front: number; side: number; back: number };
const PORCH = { w: 3, d: 2 } as const;
/** How far a stand by the fence stands from it, and one by the path from the path's edge of its cell. */
const FENCE_OFF = 0.45;
const PATH_OFF = -0.3;

/** Moves everything in a layout by whole cells. */
function shifted(l: Layout, dx: number, dz: number): Layout {
  const mx = dx * CELL;
  const mz = dz * CELL;
  const at = <T extends { x: number; z: number }>(o: T): T => ({ ...o, x: o.x + mx, z: o.z + mz });
  return {
    ...l,
    plans: l.plans.map((p) => ({ ...p, x0: p.x0 + dx, z0: p.z0 + dz, door: { cx: p.door.cx + dx, cz: p.door.cz + dz }, sign: at(p.sign), entry: at(p.entry) })),
    placements: l.placements.map(at),
    props: l.props.map(at),
    tables: l.tables.map(at),
    obstacles: l.obstacles.map(at),
    spawn: at(l.spawn),
    hall: { ...l.hall, cx0: l.hall.cx0 + dx, cz0: l.hall.cz0 + dz },
  };
}

/**
 * The house set in a yard, and what the yard holds. The yard starts small and
 * grows, a cell at a time on each side in turn, until everything the level puts
 * outside has the place it asked for, as a room grows.
 */
function withYard(house: Layout, outside: Outside): Layout {
  let m: Margins = { ...YARD };
  let best: { l: Layout; r: YardResult } | null = null;
  for (let step = 0; ; step++) {
    const l = yardGrid(house, outside, m);
    const r = furnishYard(l, outside);
    const lost = (x: YardResult) => x.dropped.length * 1000 + x.lostDecor.length * 10 + x.moved.length + x.movedDecor.length;
    if (!best || lost(r) < lost(best.r)) best = { l, r };
    // Only what a bigger yard would help: the porch and the house's front are the size the house makes them.
    const helps = (w: Widget) => {
      const asked = askedPlace(outside, w);
      return asked !== 'porch' && !(asked === 'front' && specOf(w.type).mount === 'wall');
    };
    if (!r.dropped.length && !r.moved.some(helps) && !r.lostDecor.length) {
      best = { l, r };
      break;
    }
    const grow = (['front', 'side', 'back'] as const)[step % 3]!;
    if (m.front >= YARD_MAX.front && m.side >= YARD_MAX.side && m.back >= YARD_MAX.back) break;
    m = { ...m, [grow]: Math.min(YARD_MAX[grow], m[grow] + 1) };
  }
  const { l, r } = best;
  const y = l.yard!;
  const notes = [...l.notes];
  for (const w of r.moved) notes.push(`"${w.label}" outside couldn't go where it asked (${askedPlace(outside, w) ?? 'two faces wide'}), so it went where there was room.`);
  for (const w of r.dropped) notes.push(`"${w.label}" didn't fit in the yard, which is as large as a yard gets.`);
  if (r.lostDecor.length) notes.push(`The yard had no room left for ${r.lostDecor.length} of its decor (${r.lostDecor.map((d) => d.type).join(', ')}).`);
  if (r.movedDecor.length) notes.push(`${r.movedDecor.length} of the yard's decor (${r.movedDecor.map((d) => d.type).join(', ')}) couldn't go where it asked, so it went where there was room.`);
  // What's flagged inside shows outside: a room's window, and a lantern by the front door for anything at all.
  const flagged = (ws: Widget[]) => ws.some((w) => attentionOf(w) !== null);
  const windows = y.windows.map((w) => ({ ...w, lit: flagged(l.plans[w.zone - 1]!.room.widgets) }));
  const lantern = l.placements.some((p) => p.zone !== y.zone && attentionOf(p.widget) !== null);
  return {
    ...l,
    placements: [...l.placements, ...r.placements],
    props: [...l.props, ...r.props],
    tables: [...l.tables, ...r.tables],
    obstacles: [...l.obstacles, ...r.obstacles],
    dropped: [...l.dropped, ...r.dropped],
    notes,
    yard: { ...y, placed: r.placed, stands: r.stands, lamps: [...y.lamps, ...r.lamps], windows, lantern },
  };
}

/** The grid of a house in a yard of given margins: no widgets or decor outside yet. */
function yardGrid(house: Layout, outside: Outside, m: Margins): Layout {
  const l = shifted(house, m.front, m.side);
  const cols = house.cols + m.front + m.back;
  const rows = house.rows + 2 * m.side;
  const floor = new Uint8Array(cols * rows);
  const zone = new Int16Array(cols * rows);
  const door = new Uint8Array(cols * rows);
  const ground = new Uint8Array(cols * rows);
  const hx0 = m.front;
  const hz0 = m.side;
  const yardZone = house.plans.length + 1;
  for (let cz = 0; cz < rows; cz++) {
    for (let cx = 0; cx < cols; cx++) {
      const i = cz * cols + cx;
      const inHouse = cx >= hx0 && cx < hx0 + house.cols && cz >= hz0 && cz < hz0 + house.rows;
      if (inHouse) {
        const j = (cz - hz0) * house.cols + (cx - hx0);
        floor[i] = house.floor[j]!;
        zone[i] = house.zone[j]!;
        door[i] = house.door[j]!;
      } else {
        floor[i] = 1;
        zone[i] = yardZone;
        ground[i] = GROUND.grass;
      }
    }
  }
  // The front door: the house's west wall, at the end of the hall's first row. It belongs to the hall.
  const dz = l.hall.cz0 + FRONT_DOOR_LANE;
  const dcx = hx0;
  floor[dz * cols + dcx] = 1;
  zone[dz * cols + dcx] = 0;
  door[dz * cols + dcx] = 1;
  // The porch before it, centred on the door, and the path from there to the gate.
  const porch = { x0: hx0 - PORCH.d, z0: dz - Math.floor(PORCH.w / 2), w: PORCH.w, d: PORCH.d };
  for (let cz = porch.z0; cz < porch.z0 + porch.w; cz++) for (let cx = porch.x0; cx < porch.x0 + porch.d; cx++) ground[cz * cols + cx] = GROUND.porch;
  for (let cx = 0; cx < porch.x0; cx++) ground[dz * cols + cx] = GROUND.path;

  const lamps: Yard['lamps'] = [{ key: 'porch', x: hx0 * CELL - PORCH.d * CELL * 0.5, z: cellCentre(dz), kind: 'porch' }];
  // A lamp post every three cells along the path, on alternate sides, just off its edge.
  for (let cx = porch.x0 - 2, k = 0; cx >= 1; cx -= 3, k++) lamps.push({ key: `post-${cx}`, x: cellCentre(cx), z: cellCentre(dz) + (k % 2 ? 1 : -1) * (CELL / 2 + 0.05), kind: 'post' });
  const posts = [porch.z0 * CELL + 0.15, (porch.z0 + porch.w) * CELL - 0.15].map((z) => ({ x: porch.x0 * CELL + 0.15, z }));
  const obstacles = [...l.obstacles, ...posts.map((p) => ({ ...p, r: 0.14 })), ...lamps.filter((p) => p.kind === 'post').map((p) => ({ x: p.x, z: p.z, r: 0.14 }))];

  // A window on the house for each room, on its side of the house, in line with its door.
  const hz1 = hz0 + house.rows;
  const windows = l.plans.map((p) => {
    const north = p.side === 'north';
    return { zone: p.zone, cx: p.door.cx, cz: north ? hz0 - 1 : hz1, x: cellCentre(p.door.cx), z: (north ? hz0 : hz1) * CELL, rotY: north ? Math.PI : 0, lit: false };
  });

  const yardStyle: Style = { ...l.styles[0]!, accent: outside.style.groundColour };
  const yard: Yard = {
    zone: yardZone,
    style: outside.style,
    sky: outside.sky,
    ground,
    house: { x0: hx0, z0: hz0, x1: hx0 + house.cols, z1: hz1 },
    door: { cx: dcx, cz: dz },
    porch,
    gate: { cx: 0, cz: dz },
    // On the path, a few steps out from the porch, looking at the house.
    entry: { x: cellCentre(Math.max(0, porch.x0 - 2)), z: cellCentre(dz), yaw: -Math.PI / 2 },
    lamps,
    posts,
    placed: {},
    stands: [],
    windows,
    lantern: false,
  };
  return { ...l, cols, rows, floor, zone, door, obstacles, styles: [...l.styles, yardStyle], yard };
}

type YardResult = {
  placements: Placement[];
  props: Prop[];
  tables: Table[];
  obstacles: Obstacle[];
  dropped: Widget[];
  moved: Widget[];
  lostDecor: Decor[];
  /** Decor that went somewhere other than where it asked. */
  movedDecor: Decor[];
  placed: Record<string, YardPlace>;
  stands: Yard['stands'];
  lamps: Yard['lamps'];
};

/** The order a widget that asks for no place tries the yard's places in. */
const YARD_ORDER: YardPlace[] = ['porch', 'front', 'path', 'gate', 'left', 'right', 'back'];

/**
 * Everything the level puts outside, in a yard of one size. Wall widgets hang
 * on the house (the porch, the front, its sides and back) or on a stand the
 * game puts by the path, the gate or the fence. Floor widgets and decor stand
 * on the grass, clear of the path, facing the way the player comes.
 */
function furnishYard(l: Layout, outside: Outside): YardResult {
  const y = l.yard!;
  const { cols, rows } = l;
  const zone = y.zone;
  const dz = y.door.cz;
  const { x0: hx0, x1: hx1, z0: hz0, z1: hz1 } = y.house;
  const px0 = y.porch.x0;
  const out: YardResult = { placements: [], props: [], tables: [], obstacles: [], dropped: [], moved: [], lostDecor: [], movedDecor: [], placed: {}, stands: [], lamps: [] };
  const windowAt = new Set(y.windows.map((w) => `${w.cx},${w.cz}`));
  // The path's lamp posts stand just off its edge: no stand on that side of that cell.
  const postAt = new Set(y.lamps.filter((p) => p.kind === 'post').map((p) => `${Math.floor(p.x / CELL)},${p.z < cellCentre(dz) ? 'N' : 'S'}`));
  const range = (a: number, b: number) => Array.from({ length: Math.max(0, b - a) }, (_, i) => a + i);

  // ---- walls: on the house, or on a stand ----
  const house = (cx: number, cz: number, dir: Dir): Face | null => (windowAt.has(`${cx},${cz}`) ? null : { cx, cz, dir });
  const fence = (cx: number, cz: number, dir: Dir): Face => ({ cx, cz, dir, off: FENCE_OFF, stand: true });
  const inOrder = (w: Wall): Wall => {
    // Faces are handed out in the order they're listed; pairs never cross a gap.
    w.single = w.faces.map((_, i) => i).filter((i) => w.faces[i]);
    w.pairs = w.single.filter((i) => w.faces[i + 1]);
    return w;
  };
  const near = (zs: number[], to: number) => [...zs].sort((a, b) => Math.abs(a - to) - Math.abs(b - to) || a - b);
  const porchRows = new Set(range(y.porch.z0, y.porch.z0 + y.porch.w));
  const pathCells = range(1, px0).reverse(); // from the porch out to the gate
  const pathFaces: Array<Face | null> = [];
  for (const cx of pathCells) {
    for (const dir of ['N', 'S'] as const) pathFaces.push(postAt.has(`${cx},${dir}`) ? null : { cx, cz: dz, dir, off: PATH_OFF, stand: true });
    pathFaces.push(null);
  }
  const walls: Wall[] = [
    inOrder(wall('porch', [house(hx0 - 1, dz - 1, 'E'), null, house(hx0 - 1, dz + 1, 'E')], 0)),
    wall('front', range(hz0, hz1).map((cz) => (porchRows.has(cz) ? null : house(hx0 - 1, cz, 'E'))), dz - hz0),
    inOrder(wall('path', pathFaces, 0)),
    // By the gate: along the fence either side of it, outwards.
    wall('gate', [...range(1, dz).reverse().map((cz) => fence(0, cz, 'W')), null, ...range(dz + 1, rows - 1).map((cz) => fence(0, cz, 'W'))], dz - 1),
    inOrder(wall('left', [...range(hx0, hx1).map((cx) => house(cx, hz0 - 1, 'S')), null, ...range(1, cols - 1).map((cx) => fence(cx, 0, 'N'))], 0)),
    inOrder(wall('right', [...range(hx0, hx1).map((cx) => house(cx, hz1, 'N')), null, ...range(1, cols - 1).map((cx) => fence(cx, rows - 1, 'S'))], 0)),
    inOrder(wall('back', [...near(range(hz0, hz1), (hz0 + hz1 - 1) / 2).map((cz) => house(hx1, cz, 'W')), null, ...near(range(1, rows - 1), (rows - 1) / 2).map((cz) => fence(cols - 1, cz, 'E'))], 0)),
  ];
  // The gate's faces, nearest the gate first, on both sides in turn.
  const gate = walls[3]!;
  const gateZ = (i: number) => gate.faces[i]!.cz;
  gate.single = gate.faces.map((_, i) => i).filter((i) => gate.faces[i]).sort((a, b) => Math.abs(gateZ(a) - dz) - Math.abs(gateZ(b) - dz) || gateZ(a) - gateZ(b));
  gate.pairs = gate.single.filter((i) => gate.faces[i + 1]);
  // The front wall's faces, nearest the porch first, on both sides in turn.
  const front = walls[1]!;
  front.single = front.faces.map((_, i) => i).filter((i) => front.faces[i]).sort((a, b) => Math.abs(a + hz0 - dz) - Math.abs(b + hz0 - dz) || a - b);
  const byPlace = new Map(walls.map((w) => [w.place, w]));
  const order = YARD_ORDER.map((p) => byPlace.get(p)!);
  const slots = new WallSlots(walls, order, order.flatMap((w) => w.single.map((i): [Wall, number] => [w, i])));

  // ---- floor: cells of grass, by where they are ----
  type Cell = { cx: number; cz: number; region: YardPlace; rotY: number; taken: boolean };
  const cells: Cell[] = [];
  for (let cz = 0; cz < rows; cz++) {
    for (let cx = 0; cx < cols; cx++) {
      if (y.ground[cz * cols + cx] !== GROUND.grass) continue;
      // The cells along the house are where it's looked at from: what hangs there, and the windows.
      const alongHouse = (cx === hx0 - 1 && cz >= hz0 - 1 && cz <= hz1) || (cx === hx1 && cz >= hz0 - 1 && cz <= hz1) || ((cz === hz0 - 1 || cz === hz1) && cx >= hx0 - 1 && cx <= hx1);
      if (alongHouse) continue;
      const region: YardPlace = cx < hx0 ? 'front' : cx >= hx1 ? 'back' : cz < hz0 ? 'left' : 'right';
      const rotY = region === 'back' ? -Math.PI / 2 : region === 'left' ? 0 : region === 'right' ? Math.PI : cz < dz ? 0 : Math.PI;
      cells.push({ cx, cz, region, rotY, taken: false });
    }
  }
  const porchCells: Cell[] = [-1, 1].map((k) => ({ cx: px0, cz: dz + k, region: 'porch', rotY: k < 0 ? 0 : Math.PI, taken: false }));
  const regionRank: Record<YardPlace, (c: Cell) => number> = {
    porch: () => 0,
    // Beside the path first, nearest the porch.
    front: (c) => Math.abs(c.cz - dz) * 10 + (px0 - c.cx),
    path: (c) => (Math.abs(c.cz - dz) === 1 && c.cx < px0 ? 0 : 1000) + (px0 - c.cx),
    gate: (c) => c.cx * 10 + Math.abs(c.cz - dz),
    // Out by the fence, facing the house, from the front end.
    left: (c) => c.cz * 100 + (c.cx - hx0),
    right: (c) => (rows - 1 - c.cz) * 100 + (c.cx - hx0),
    back: (c) => (cols - 1 - c.cx) * 100 + Math.abs(c.cz - (hz0 + hz1 - 1) / 2),
  };
  const inRegion = (c: Cell, p: YardPlace) => (p === 'path' ? c.region === 'front' && Math.abs(c.cz - dz) === 1 : p === 'gate' ? c.region === 'front' && c.cx <= 2 : c.region === p);
  const takeCell = (place: YardPlace | undefined, rank?: (c: Cell) => number): Cell | null => {
    const pool = place === 'porch' ? porchCells : cells;
    const order = (c: Cell) => (place ? (inRegion(c, place) ? 0 : 1e6) + (rank ?? regionRank[place])(c) : YARD_ORDER.indexOf(c.region === 'porch' ? 'front' : c.region) * 1e5 + (rank ?? regionRank[c.region])(c));
    const best = pool.filter((c) => !c.taken && (place === 'porch' || place === undefined || inRegion(c, place) || !rank)).sort((a, b) => order(a) - order(b))[0];
    if (!best) return place === 'porch' ? takeCell(undefined, rank) : null;
    best.taken = true;
    return best;
  };
  const centreOf = (c: Cell) => ({ x: cellCentre(c.cx), z: cellCentre(c.cz) });

  // ---- widgets ----
  const tables = groupOntoTables('outside', outside.widgets);
  const put = (widget: Widget, asked: YardPlace | undefined): void => {
    const mount = specOf(widget.type).mount;
    if (mount === 'wall') {
      const pick = slots.take(spanOf(widget), asked);
      if (!pick) return void out.dropped.push(widget);
      if (pick.moved) out.moved.push(widget);
      out.placed[widget.id] = pick.wall as YardPlace;
      out.placements.push({ widget, zone, mount: 'wall', ...pick.pose, span: pick.span });
      if (pick.faces[0]!.stand) {
        out.stands.push({ key: widget.id, x: pick.pose.x, z: pick.pose.z, rotY: pick.pose.rotY, span: pick.span });
        out.obstacles.push({ x: pick.pose.x - Math.sin(pick.pose.rotY) * 0.05, z: pick.pose.z - Math.cos(pick.pose.rotY) * 0.05, r: pick.span === 2 ? 0.5 : 0.35 });
      }
      return;
    }
    if (mount === 'table') {
      const g = tables.get(widget.id)!;
      if (g.spot === undefined) {
        const c = takeCell(asked);
        g.spot = c ? centreOf(c) : null;
        if (c) {
          (g as TableGroup & { rotY?: number; region?: YardPlace }).rotY = c.rotY;
          (g as TableGroup & { region?: YardPlace }).region = c.region;
          out.tables.push({ key: g.key, zone, ...g.spot!, rotY: c.rotY, places: g.members.length });
          out.obstacles.push({ ...g.spot!, r: TABLE.radius });
          if (asked && c.region !== asked && !(asked === 'path' || asked === 'gate')) out.moved.push(widget);
        }
      }
      if (!g.spot) return void out.dropped.push(widget);
      const rotY = (g as TableGroup & { rotY?: number }).rotY ?? 0;
      const off = (g.members.indexOf(widget) - (g.members.length - 1) / 2) * TABLE.pitch;
      out.placed[widget.id] = (g as TableGroup & { region?: YardPlace }).region ?? 'front';
      out.placements.push({ widget, zone, mount: 'table', x: g.spot.x + Math.cos(rotY) * off, y: TABLE.top, z: g.spot.z - Math.sin(rotY) * off, rotY, span: 1 });
      return;
    }
    const c = takeCell(asked);
    if (!c) return void out.dropped.push(widget);
    if (asked && c.region !== asked && !inRegion(c, asked)) out.moved.push(widget);
    const at = centreOf(c);
    out.placed[widget.id] = asked && inRegion(c, asked) ? asked : c.region;
    out.placements.push({ widget, zone, mount: 'floor', ...at, y: 0, rotY: c.rotY, span: 1 });
    out.obstacles.push({ ...at, r: specOf(widget.type).radius });
  };
  // What hangs goes first, so a stand's cell of grass is known to be taken before anything stands on the grass.
  const hangs = (w: Widget) => specOf(w.type).mount === 'wall';
  for (const first of [true, false]) {
    for (const w of outside.widgets) if (hangs(w) === first && askedPlace(outside, w)) put(w, askedPlace(outside, w));
    for (const w of outside.widgets) if (hangs(w) === first && !askedPlace(outside, w)) put(w, undefined);
    if (first) {
      for (const st of out.stands) {
        const c = cells.find((k) => k.cx === Math.floor(st.x / CELL) && k.cz === Math.floor(st.z / CELL));
        if (c) c.taken = true;
      }
    }
  }
  const at = new Map(outside.widgets.map((w, i) => [w.id, i]));
  out.placements.sort((a, b) => at.get(a.widget.id)! - at.get(b.widget.id)!);

  // ---- decor ----
  let n = 0;
  const free = (x: number, z: number, r: number) => ![...l.obstacles, ...out.obstacles].some((o) => (o.x - x) ** 2 + (o.z - z) ** 2 < (o.r + r) ** 2) && !out.stands.some((s) => Math.hypot(s.x - x, s.z - z) < 1.2);
  const prop = (decor: Decor, x: number, z: number, rotY: number, r: number | number[]): void => {
    out.props.push({ key: `outside/decor-${n++}-${decor.type}`, decor, zone, x, z, rotY });
    // A long thing blocks along its length: circles at offsets along it.
    for (const o of Array.isArray(r) ? r : [0]) out.obstacles.push({ x: x + Math.cos(rotY) * o, z: z - Math.sin(rotY) * o, r: Array.isArray(r) ? 0.42 : r });
  };
  // Spots along a line, each tried in turn: beds along the house and the path, hedges inside the fence.
  type Spot = { x: number; z: number; rotY: number; region: YardPlace };
  const frontBeds: Spot[] = near(range(hz0, hz1).filter((cz) => !porchRows.has(cz)), dz).map((cz) => ({ x: hx0 * CELL - 0.42, z: cellCentre(cz), rotY: Math.PI / 2, region: 'front' as YardPlace }));
  const sideBeds = (cz: number, z: number, region: YardPlace): Spot[] => range(hx0, hx1).map((cx) => ({ x: cellCentre(cx), z, rotY: 0, region })).filter(() => cz >= 0);
  const pathBeds: Spot[] = pathCells.flatMap((cx) => [{ x: cellCentre(cx), z: dz * CELL - 0.5, rotY: 0, region: 'path' as YardPlace }, { x: cellCentre(cx), z: (dz + 1) * CELL + 0.5, rotY: 0, region: 'path' as YardPlace }]);
  const beds: Record<YardPlace, Spot[]> = {
    porch: frontBeds,
    front: frontBeds,
    path: pathBeds,
    gate: [...pathBeds].reverse(),
    left: sideBeds(hz0 - 1, hz0 * CELL - 0.42, 'left'),
    right: sideBeds(hz1, hz1 * CELL + 0.42, 'right'),
    back: near(range(hz0, hz1), (hz0 + hz1 - 1) / 2).map((cz) => ({ x: hx1 * CELL + 0.42, z: cellCentre(cz), rotY: Math.PI / 2, region: 'back' as YardPlace })),
  };
  const fenceRun = (region: YardPlace): Spot[] =>
    region === 'left'
      ? range(1, cols - 1).map((cx) => ({ x: cellCentre(cx), z: 0.62, rotY: 0, region }))
      : region === 'right'
        ? range(1, cols - 1).map((cx) => ({ x: cellCentre(cx), z: rows * CELL - 0.62, rotY: 0, region }))
        : region === 'back'
          ? range(1, rows - 1).map((cz) => ({ x: cols * CELL - 0.62, z: cellCentre(cz), rotY: Math.PI / 2, region }))
          : near(range(1, rows - 1).filter((cz) => Math.abs(cz - dz) > 1), dz).map((cz) => ({ x: 0.62, z: cellCentre(cz), rotY: Math.PI / 2, region: 'front' as YardPlace }));
  const used = new Set<string>();
  const takeSpot = (lists: Spot[][], r: number): Spot | null => {
    for (const list of lists) {
      for (const s of list) {
        const k = `${s.x.toFixed(2)},${s.z.toFixed(2)}`;
        if (used.has(k) || !free(s.x, s.z, r)) continue;
        used.add(k);
        return s;
      }
    }
    return null;
  };
  // Trees and rocks: out of the way, in the corners and along the sides, the front first.
  const farRank = (c: Cell) => (c.region === 'front' ? -Math.abs(c.cz - dz) * 10 + c.cx : c.region === 'back' ? -c.cx : c.region === 'left' ? c.cz * 10 - c.cx * 0.01 : (rows - c.cz) * 10 - c.cx * 0.01);
  const regionsFrom = (asked: YardPlace | undefined, first: YardPlace[]): YardPlace[] => (asked ? [asked, ...first.filter((p) => p !== asked)] : first);
  for (const { decor, place } of outside.decor) {
    const t = decor.type;
    let ok = true;
    if (t === 'flowers') {
      const s = takeSpot(regionsFrom(place, ['front', 'path', 'left', 'right', 'back']).map((p) => beds[p]), 0.3);
      if (s) prop(decor, s.x, s.z, s.rotY, [-0.5, 0.5]);
      else ok = false;
    } else if (t === 'hedge') {
      const s = takeSpot(regionsFrom(place === 'gate' || place === 'path' || place === 'porch' ? 'front' : place, ['front', 'left', 'right', 'back']).map(fenceRun), 0.4);
      if (s) prop(decor, s.x, s.z, s.rotY, [-0.6, 0, 0.6]);
      else ok = false;
    } else if (t === 'lamppost' && (!place || place === 'path' || place === 'gate' || place === 'front')) {
      // Along the path, on the side and in the cells its own posts left free.
      const spots = pathCells.flatMap((cx) => (['N', 'S'] as const).filter((d) => !postAt.has(`${cx},${d}`)).map((d) => ({ x: cellCentre(cx) + 0.7, z: cellCentre(dz) + (d === 'N' ? -1 : 1) * (CELL / 2 + 0.05), rotY: 0, region: 'path' as YardPlace })));
      const s = takeSpot([place === 'gate' ? [...spots].reverse() : spots], 0.2);
      if (s) {
        prop(decor, s.x, s.z, 0, 0.14);
        out.lamps.push({ key: `decor-${n}`, x: s.x, z: s.z, kind: 'post' });
      } else ok = false;
    } else if ((t === 'plant' || t === 'lamp') && (!place || place === 'porch')) {
      // Pots and lamps stand on the porch: by its posts, then against the house beside the door.
      const corners: Spot[] = [
        { x: px0 * CELL + 0.45, z: y.porch.z0 * CELL + 0.5, rotY: 0, region: 'porch' },
        { x: px0 * CELL + 0.45, z: (y.porch.z0 + y.porch.w) * CELL - 0.5, rotY: 0, region: 'porch' },
        { x: hx0 * CELL - 0.35, z: dz * CELL - 0.4, rotY: 0, region: 'porch' },
        { x: hx0 * CELL - 0.35, z: (dz + 1) * CELL + 0.4, rotY: 0, region: 'porch' },
      ];
      const s = takeSpot([corners], 0.25);
      if (s) prop(decor, s.x, s.z, -Math.PI / 2, 0.26);
      else {
        const c = takeCell(undefined, farRank);
        if (c) prop(decor, cellCentre(c.cx), cellCentre(c.cz), c.rotY, 0.3);
        else ok = false;
      }
    } else {
      // A tree, a rock, a bench, or anything else that takes a cell of grass.
      const rank = t === 'bench' ? undefined : t === 'rock' ? (c: Cell) => farRank(c) + (hash32(`${c.cx},${c.cz}`) % 40) : farRank;
      const c = takeCell(place, rank);
      if (c) {
        const at = centreOf(c);
        prop(decor, at.x, at.z, c.rotY, t === 'tree' ? 0.4 : t === 'rock' ? 0.55 : t === 'lamppost' ? 0.14 : 0.6);
        if (t === 'lamppost') out.lamps.push({ key: `decor-${n}`, ...at, kind: 'post' });
        if (place && !inRegion(c, place)) out.movedDecor.push(decor);
      } else ok = false;
    }
    if (!ok) out.lostDecor.push(decor);
  }
  return out;
}

/** A small stable hash, for variety that's the same every time. */
function hash32(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * How far outside the player is, from 0 (inside) to 1 (in the yard): it rises
 * across the front door, from a step inside it to its outer edge. The light
 * and the fog follow it.
 */
export function outdoorness(layout: Layout, x: number, z: number): number {
  const yard = layout.yard;
  if (!yard) return 0;
  const zone = zoneAt(layout, x, z);
  if (zone === yard.zone) return 1;
  if (zone !== 0) return 0;
  const outer = yard.door.cx * CELL;
  const inner = outer + CELL + 1.5;
  if (x > inner || Math.abs(z - cellCentre(yard.door.cz)) > CELL * 1.5) return 0;
  return Math.max(0, Math.min(1, (inner - x) / (inner - outer)));
}

/** True when a zone is the yard. */
export const isYard = (layout: Layout, zone: number): boolean => layout.yard !== undefined && zone === layout.yard.zone;

export function zoneAt(layout: Layout, x: number, z: number): number {
  const cx = Math.floor(x / CELL);
  const cz = Math.floor(z / CELL);
  if (cx < 0 || cz < 0 || cx >= layout.cols || cz >= layout.rows) return -1;
  return layout.zone[cz * layout.cols + cx]!;
}

/** True when a circle of radius `r` at (x, z) overlaps a wall or a piece of furniture. */
export function blocked(layout: Layout, x: number, z: number, r = PLAYER_R): boolean {
  const { cols, rows, floor } = layout;
  const x0 = Math.floor((x - r) / CELL);
  const x1 = Math.floor((x + r) / CELL);
  const z0 = Math.floor((z - r) / CELL);
  const z1 = Math.floor((z + r) / CELL);
  for (let cz = z0; cz <= z1; cz++) {
    for (let cx = x0; cx <= x1; cx++) {
      if (cx >= 0 && cz >= 0 && cx < cols && cz < rows && floor[cz * cols + cx]) continue;
      // Nearest point of the solid cell to the circle's centre.
      const nx = Math.max(cx * CELL, Math.min(x, (cx + 1) * CELL));
      const nz = Math.max(cz * CELL, Math.min(z, (cz + 1) * CELL));
      if ((x - nx) ** 2 + (z - nz) ** 2 < r * r) return true;
    }
  }
  for (const o of layout.obstacles) if ((x - o.x) ** 2 + (z - o.z) ** 2 < (r + o.r) ** 2) return true;
  return false;
}

/** Where a move ends up: the whole step when it's free, else whatever slides along the wall. */
export function slide(layout: Layout, x: number, z: number, dx: number, dz: number, r = PLAYER_R): { x: number; z: number } {
  // Steps shorter than the radius, so a fast frame can't jump a wall.
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (r * 0.5)));
  for (let i = 0; i < n; i++) {
    const sx = dx / n;
    const sz = dz / n;
    if (!blocked(layout, x + sx, z + sz, r)) {
      x += sx;
      z += sz;
    } else if (!blocked(layout, x + sx, z, r)) {
      x += sx;
    } else if (!blocked(layout, x, z + sz, r)) {
      z += sz;
    } else break;
  }
  return { x, z };
}

/**
 * Where the player stands once the plan has changed under them: in the same
 * room, as far from its door as they were, so a level redrawn mid-walk doesn't
 * throw them back to the start. Null when they were nowhere that still exists.
 */
export function carryOver(prev: Layout, next: Layout, at: { x: number; z: number; yaw: number }): { x: number; z: number; yaw: number } | null {
  const z = zoneAt(prev, at.x, at.z);
  if (z < 0) return null;
  // In the yard: as far from the front door as before, when there is still a yard.
  if (isYard(prev, z)) {
    if (!next.yard) return null;
    const want = { x: next.yard.entry.x + (at.x - prev.yard!.entry.x), z: next.yard.entry.z + (at.z - prev.yard!.entry.z), yaw: at.yaw };
    if (zoneAt(next, want.x, want.z) === next.yard.zone && !blocked(next, want.x, want.z)) return want;
    return { ...next.yard.entry };
  }
  let from = prev.spawn;
  let to = next.spawn;
  let flip = false;
  if (z > 0) {
    const was = prev.plans[z - 1]!;
    const now = next.plans.find((p) => p.room.id === was.room.id);
    if (!now) return null;
    from = was.entry;
    to = now.entry;
    flip = was.side !== now.side;
  }
  // Across a flip from one side of the hall to the other, the room is the same room turned around.
  const k = flip ? -1 : 1;
  const want = { x: to.x + (at.x - from.x) * k, z: to.z + (at.z - from.z) * k, yaw: at.yaw + (flip ? Math.PI : 0) };
  const zone = z === 0 ? 0 : next.plans.findIndex((p) => p.room.id === prev.plans[z - 1]!.room.id) + 1;
  if (zoneAt(next, want.x, want.z) === zone && !blocked(next, want.x, want.z)) return want;
  return { ...to, yaw: z === 0 ? at.yaw : to.yaw };
}

/** Which wall of its room a wall widget hangs on, as seen on walking in. Null in the hall, or for something on the floor. */
export function wallOf(layout: Layout, p: Placement): 'back' | 'front' | 'left' | 'right' | null {
  const plan = layout.plans[p.zone - 1];
  if (!plan || p.mount !== 'wall') return null;
  const north = plan.side === 'north';
  // The cell just in front of it is the room cell whose wall it hangs on.
  const cx = Math.floor((p.x + Math.sin(p.rotY) * 0.3) / CELL);
  const cz = Math.floor((p.z + Math.cos(p.rotY) * 0.3) / CELL);
  if (Math.abs(Math.cos(p.rotY)) > 0.5) return (cz === plan.z0) === north ? 'back' : 'front';
  return (cx === plan.x0) === north ? 'left' : 'right';
}

/** The plan as text, for tests and for reading a layout in a terminal. */
export function ascii(layout: Layout): string {
  const lines: string[] = [];
  for (let cz = 0; cz < layout.rows; cz++) {
    let line = '';
    for (let cx = 0; cx < layout.cols; cx++) {
      const i = cz * layout.cols + cx;
      const g = layout.yard?.ground[i] ?? 0;
      line += !layout.floor[i] ? '#' : g ? ' ,=_'[g]! : layout.door[i] ? '+' : layout.zone[i] === 0 ? '.' : String.fromCharCode(96 + (layout.zone[i]! % 26 || 26));
    }
    lines.push(line);
  }
  return lines.join('\n');
}
