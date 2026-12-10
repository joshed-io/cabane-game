import { MOUNT, type Room, type Widget, type WidgetType, type World } from './schema';

// Turns a world into a floor plan.
//
// The plan is a grid of square cells, each solid or floor, like an early
// first-person game. Everything else is read off that one grid: the walls to
// draw, what the player can't walk through, the top-down map, and where widgets
// hang. A hall runs west to east, with rooms off it to the north and south.

/** Metres per cell. */
export const CELL = 2;
export const WALL_H = 3.2;
export const DOOR_H = 2.3;
export const EYE_H = 1.6;
export const PLAYER_R = 0.32;
const HALL_W = 2;

const MAX_W = 12;
const MAX_D = 8;

export type Dir = 'N' | 'S' | 'E' | 'W';

export type Placement = {
  widget: Widget;
  /** Zone the widget is in: a room's index + 1, or 0 for the hall. */
  zone: number;
  mount: 'wall' | 'floor';
  x: number;
  y: number;
  z: number;
  /** Rotation about the vertical axis. A widget's front faces +z before it's turned. */
  rotY: number;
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
  obstacles: Obstacle[];
  spawn: { x: number; z: number; yaw: number };
  /** Widgets that didn't fit in their room. */
  dropped: Widget[];
};

const FLOOR_RADIUS: Partial<Record<WidgetType, number>> = { notebooks: 0.8, flashcards: 0.5, quiz: 0.5, page: 0.45, unknown: 0.5 };

function chooseSize(nWall: number, nFloor: number): { w: number; d: number } {
  let best: { w: number; d: number } | null = null;
  for (let d = 3; d <= MAX_D; d++) {
    for (let w = d; w <= MAX_W; w++) {
      if (2 * (w + d) - 1 < nWall || (w - 2) * (d - 2) < nFloor) continue;
      if (!best || w * d < best.w * best.d || (w * d === best.w * best.d && w - d < best.w - best.d)) best = { w, d };
    }
  }
  return best ?? { w: MAX_W, d: MAX_D };
}

/** The centre of a cell, in metres. */
export const cellCentre = (c: number) => (c + 0.5) * CELL;

type Face = { cx: number; cz: number; dir: Dir };

/** A point on a wall face, a little off the wall, and the turn that faces it into the room. */
export function facePose(face: Face, y: number, off = 0.04): { x: number; y: number; z: number; rotY: number } {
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

/** Wall faces of a room, most prominent first: the wall you face on entering, from its middle outwards. */
function wallFaces(p: Pick<RoomPlan, 'x0' | 'z0' | 'w' | 'd' | 'side' | 'door'>): Face[] {
  const { x0, z0, w, d, side, door } = p;
  const back: Dir = side === 'north' ? 'N' : 'S';
  const front: Dir = side === 'north' ? 'S' : 'N';
  const backRow = side === 'north' ? z0 : z0 + d - 1;
  const frontRow = side === 'north' ? z0 + d - 1 : z0;
  const byDoor = (a: number, b: number) => Math.abs(a - door.cx) - Math.abs(b - door.cx) || a - b;
  const cols = Array.from({ length: w }, (_, i) => x0 + i);

  const faces: Face[] = [...cols].sort(byDoor).map((cx) => ({ cx, cz: backRow, dir: back }));
  // Side walls, from the back of the room towards the door, left and right in turn.
  for (let i = 0; i < d; i++) {
    const cz = side === 'north' ? z0 + i : z0 + d - 1 - i;
    faces.push({ cx: x0, cz, dir: 'W' }, { cx: x0 + w - 1, cz, dir: 'E' });
  }
  for (const cx of [...cols].sort(byDoor)) if (cx !== door.cx) faces.push({ cx, cz: frontRow, dir: front });
  return faces;
}

/** Cells that touch no wall, nearest the middle of the room first. */
function floorSpots(p: Pick<RoomPlan, 'x0' | 'z0' | 'w' | 'd'>): Array<{ cx: number; cz: number }> {
  const spots: Array<{ cx: number; cz: number }> = [];
  for (let cz = p.z0 + 1; cz <= p.z0 + p.d - 2; cz++) for (let cx = p.x0 + 1; cx <= p.x0 + p.w - 2; cx++) spots.push({ cx, cz });
  const mx = p.x0 + (p.w - 1) / 2;
  const mz = p.z0 + (p.d - 1) / 2;
  const dist = (s: { cx: number; cz: number }) => (s.cx - mx) ** 2 + (s.cz - mz) ** 2;
  return spots.sort((a, b) => dist(a) - dist(b) || a.cz - b.cz || a.cx - b.cx);
}

export function buildLayout(world: World, hallWidgets: Widget[] = []): Layout {
  const sized = world.rooms.map((room) => {
    const nWall = room.widgets.filter((t) => MOUNT[t.type] === 'wall').length;
    const nFloor = room.widgets.filter((t) => MOUNT[t.type] === 'floor').length;
    return { room, ...chooseSize(nWall, nFloor) };
  });

  // Each room goes to whichever side of the hall is shorter so far.
  const sides: Record<'north' | 'south', { cursor: number; items: Array<(typeof sized)[number] & { x0: number }> }> = {
    north: { cursor: 1, items: [] },
    south: { cursor: 1, items: [] },
  };
  const order: Array<{ side: 'north' | 'south'; i: number }> = [];
  for (const s of sized) {
    const side = sides.north.cursor <= sides.south.cursor ? 'north' : 'south';
    order.push({ side, i: sides[side].items.length });
    sides[side].items.push({ ...s, x0: sides[side].cursor });
    sides[side].cursor += s.w + 1;
  }

  const hallLen = Math.max(4, sides.north.cursor - 2, sides.south.cursor - 2);
  const cols = hallLen + 2;
  const dn = Math.max(0, ...sides.north.items.map((s) => s.d));
  const ds = Math.max(0, ...sides.south.items.map((s) => s.d));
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
  const obstacles: Obstacle[] = [];
  const dropped: Widget[] = [];

  order.forEach(({ side, i }, index) => {
    const s = sides[side].items[i]!;
    const z = index + 1;
    const doorRow = side === 'north' ? hallRow - 1 : hallRow + HALL_W;
    const z0 = side === 'north' ? doorRow - s.d : doorRow + 1;
    const doorCx = s.x0 + Math.floor(s.w / 2);
    for (let cz = z0; cz < z0 + s.d; cz++) for (let cx = s.x0; cx < s.x0 + s.w; cx++) set(cx, cz, z);
    set(doorCx, doorRow, z);
    door[doorRow * cols + doorCx] = 1;

    const hallFace: Face = side === 'north' ? { cx: doorCx, cz: hallRow, dir: 'N' } : { cx: doorCx, cz: hallRow + HALL_W - 1, dir: 'S' };
    const inside = side === 'north' ? z0 + s.d - 1 : z0;
    const plan: RoomPlan = {
      room: s.room,
      zone: z,
      side,
      x0: s.x0,
      z0,
      w: s.w,
      d: s.d,
      door: { cx: doorCx, cz: doorRow },
      sign: facePose(hallFace, DOOR_H + (WALL_H - DOOR_H) / 2, 0.03),
      entry: { x: cellCentre(doorCx), z: cellCentre(inside), yaw: side === 'north' ? 0 : Math.PI },
    };
    plans.push(plan);

    const faces = wallFaces(plan);
    const spots = floorSpots(plan);
    for (const widget of s.room.widgets) {
      if (MOUNT[widget.type] === 'wall') {
        const face = faces.shift();
        if (!face) {
          dropped.push(widget);
          continue;
        }
        placements.push({ widget, zone: z, mount: 'wall', ...facePose(face, 1.55) });
      } else {
        const spot = spots.shift();
        if (!spot) {
          dropped.push(widget);
          continue;
        }
        const x = cellCentre(spot.cx);
        const zz = cellCentre(spot.cz);
        // A floor widget turns to face the door.
        placements.push({ widget, zone: z, mount: 'floor', x, y: 0, z: zz, rotY: side === 'north' ? 0 : Math.PI });
        obstacles.push({ x, z: zz, r: FLOOR_RADIUS[widget.type] ?? 0.5 });
      }
    }
  });

  // The hall's own widgets hang on its end walls, the far (east) end first.
  const hallFaces: Face[] = [];
  for (let i = 0; i < HALL_W; i++) hallFaces.push({ cx: hallLen, cz: hallRow + i, dir: 'E' });
  for (let i = 0; i < HALL_W; i++) hallFaces.push({ cx: 1, cz: hallRow + i, dir: 'W' });
  for (const widget of hallWidgets) {
    const face = hallFaces.shift();
    if (!face) {
      dropped.push(widget);
      continue;
    }
    placements.push({ widget, zone: 0, mount: 'wall', ...facePose(face, 1.55) });
  }

  return {
    cols,
    rows,
    floor,
    zone,
    door,
    plans,
    placements,
    obstacles,
    // Just inside the west end of the hall, looking down it (east is -yaw: forward is -z at yaw 0).
    spawn: { x: cellCentre(1), z: (hallRow + HALL_W / 2) * CELL, yaw: -Math.PI / 2 },
    dropped,
  };
}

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

/** The plan as text, for tests and for reading a layout in a terminal. */
export function ascii(layout: Layout): string {
  const lines: string[] = [];
  for (let cz = 0; cz < layout.rows; cz++) {
    let line = '';
    for (let cx = 0; cx < layout.cols; cx++) {
      const i = cz * layout.cols + cx;
      line += !layout.floor[i] ? '#' : layout.door[i] ? '+' : layout.zone[i] === 0 ? '.' : String.fromCharCode(96 + (layout.zone[i]! % 26 || 26));
    }
    lines.push(line);
  }
  return lines.join('\n');
}
