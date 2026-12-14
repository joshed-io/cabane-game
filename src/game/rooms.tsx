import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { CELL, DOOR_H, EYE_H, isYard, zoneAt, type Layout, type RoomPlan } from '../world/layout';
import { player } from './store';

// What isn't seen isn't visited. three.js leaves out what's outside the view,
// but not what's behind a wall, and it walks every object every frame to update
// its matrix. So each room is a group, drawn only when the player is in it or
// sees into it through its door. A hidden group is skipped whole: not drawn, not
// shadowed, and not visited for its matrices.
//
// A doorway is a tunnel one cell deep, with an opening at each end: `outer` on
// the hall, `inner` on the room. Seen from outside, the room's walls, floor and
// ceiling (which hold the tunnel's own sides) are drawn when the outer opening
// can be seen; what's in the room only when a line of sight passes through both
// openings, and each thing only when it's in line with them. From the hall at a
// glancing angle, no line passes through both, and the room costs three draws.
// From another room, the player's own doorway's two openings come first.
//
// The fog decides how far: a room whose outer opening is wholly deeper than the
// fog's far end, measured along the view as the fog is, can't be seen at all.
// What shows through its doorway then is the background, which is the fog's
// colour; the sky, which the fog doesn't cover, is kept to the front door (`Sky`
// in outside.tsx).
//
// From the yard, every room is seen through the front door first, which is a
// doorway like a room's, belonging to the hall.
//
// The hall's things are always drawn and the yard's follow `Outdoors`; this is
// for the rooms, which are where a cabin grows.

/** How much wider than the doorway an opening is taken to be, in metres: a line grazing its edge still counts. */
const SLACK = 0.05;
/** How far past the fog's far end a doorway must be before it's left out, in metres: the head's bob and a frame's lag. */
const FOG_SLACK = 0.25;

/** Off draws every room and everything in it, for comparing the picture with and without culling (`__wc.cull`). */
export const culling = { on: true };

/** Set when something comes into view: what was hidden cast no shadow, so `Lamps` (Scene.tsx) draws the shadows again soon. */
export const shadowsStale = { pending: false };

type ItemRec = { obj: THREE.Object3D; x: number; z: number; r: number };
type Seg = [[number, number], [number, number]];
type ZoneRec = {
  plan: RoomPlan;
  group: THREE.Group | null;
  items: Set<ItemRec>;
  /** What's in the room that isn't an item: its tables and decor. Shown when the room's inside can be seen. */
  inside: Set<THREE.Object3D>;
  door: THREE.Box3;
  /** The doorway's cell, on the floor. */
  cell: { x0: number; z0: number; x1: number; z1: number };
  /** The opening on the hall and the one on the room, as segments on the floor. */
  outer: Seg;
  inner: Seg;
  /** From the door's cell towards the hall. */
  out: { x: number; z: number };
};

const ZoneCtx = createContext<ZoneRec | null>(null);

/** A group that, hidden, isn't visited for its matrices either: three.js would walk it all every frame. */
export function culled(g: THREE.Object3D | null): void {
  if (!g || g.userData.culls) return;
  g.userData.culls = true;
  const update = g.updateMatrixWorld.bind(g);
  g.updateMatrixWorld = (force?: boolean) => {
    if (g.visible) update(force);
  };
}

/**
 * One thing in a room, culled by itself when the room is seen through its door:
 * `x`, `z` and `r` are a circle on the floor that holds all of it. In the hall
 * and the yard it's always drawn.
 */
export function Item({ x, z, r, children }: { x: number; z: number; r: number; children: ReactNode }) {
  const zone = useContext(ZoneCtx);
  const ref = useRef<THREE.Group>(null);
  useEffect(() => {
    const obj = ref.current;
    if (!zone || !obj) return;
    culled(obj);
    const rec = { obj, x, z, r };
    zone.items.add(rec);
    return () => {
      zone.items.delete(rec);
    };
  }, [zone, x, z, r]);
  return <group ref={ref}>{children}</group>;
}

/** What's in a room that isn't an item (tables, decor): drawn only when the room's inside can be seen. In the hall and the yard, always. */
export function Inside({ children }: { children: ReactNode }) {
  const zone = useContext(ZoneCtx);
  const ref = useRef<THREE.Group>(null);
  useEffect(() => {
    const obj = ref.current;
    if (!zone || !obj) return;
    culled(obj);
    zone.inside.add(obj);
    return () => {
      zone.inside.delete(obj);
    };
  }, [zone]);
  return <group ref={ref}>{children}</group>;
}

type Doorway = Pick<ZoneRec, 'cell' | 'outer' | 'inner' | 'out'>;

/**
 * A doorway: its cell, which way is out of it, and the opening at each end.
 * `outside` is the zone it opens onto (the hall, for a room's door); `inside` the
 * zone behind it (the room's own, or the hall for the front door).
 */
function doorway(layout: Layout, at: { cx: number; cz: number }, outside: number, inside: number): Doorway {
  const { cx, cz } = at;
  const x0 = cx * CELL;
  const z0 = cz * CELL;
  const cell = { x0, z0, x1: x0 + CELL, z1: z0 + CELL };
  const zoneOf = (x: number, z: number) =>
    x < 0 || z < 0 || x >= layout.cols || z >= layout.rows ? -1 : layout.zone[z * layout.cols + x]!;
  const sides = [
    { x: 0, z: -1 },
    { x: 0, z: 1 },
    { x: -1, z: 0 },
    { x: 1, z: 0 },
  ];
  const out =
    sides.find((d) => zoneOf(cx + d.x, cz + d.z) === outside && zoneOf(cx - d.x, cz - d.z) === inside) ??
    sides.find((d) => zoneOf(cx + d.x, cz + d.z) === outside) ??
    sides[0]!;
  // An edge of the cell, on the side `d`, a little wider than the cell.
  const edge = (d: { x: number; z: number }): Seg => {
    const mx = x0 + CELL / 2 + (d.x * CELL) / 2;
    const mz = z0 + CELL / 2 + (d.z * CELL) / 2;
    const h = CELL / 2 + SLACK;
    return d.x === 0
      ? [
          [mx - h, mz],
          [mx + h, mz],
        ]
      : [
          [mx, mz - h],
          [mx, mz + h],
        ];
  };
  return { cell, out, outer: edge(out), inner: edge({ x: -out.x, z: -out.z }) };
}

const eye = new THREE.Vector3();
const look = new THREE.Quaternion();
const turn = new THREE.Euler();
const one = new THREE.Vector3(1, 1, 1);
const view = new THREE.Matrix4();
const frustum = new THREE.Frustum();

/** The angle of a point seen from the eye, from the line `ref`; positive one way round, negative the other. */
function angle(ref: { x: number; z: number }, x: number, z: number): number {
  const px = x - eye.x;
  const pz = z - eye.z;
  return Math.atan2(ref.x * pz - ref.z * px, ref.x * px + ref.z * pz);
}

/** The angles an opening spans from the eye, from the line `ref`. */
function span(seg: Seg, ref: { x: number; z: number }): [number, number] {
  const a = angle(ref, seg[0][0], seg[0][1]);
  const b = angle(ref, seg[1][0], seg[1][1]);
  return a < b ? [a, b] : [b, a];
}

const ahead = new THREE.Vector3();

/** How far along the view the nearest part of an opening is, as the fog measures it. */
function depthOf(seg: Seg): number {
  let d = Infinity;
  for (const [x, z] of seg)
    for (const y of [0, DOOR_H]) d = Math.min(d, (x - eye.x) * ahead.x + (y - eye.y) * ahead.y + (z - eye.z) * ahead.z);
  return d;
}

/** Shows or hides, and says whether it has just come into view. */
function show(o: THREE.Object3D, on: boolean): boolean {
  if (o.visible === on) return false;
  o.visible = on;
  return on;
}

/** Every room, each in a group of its own, shown only when it can be seen. `children` draws one room's things, by zone. */
export function Rooms({ layout, children }: { layout: Layout; children: (zone: number) => ReactNode }) {
  const camera = useThree((s) => s.camera);
  const scene = useThree((s) => s.scene);
  const zones = useMemo<ZoneRec[]>(
    () =>
      layout.plans.map((plan) => {
        const x0 = plan.door.cx * CELL;
        const z0 = plan.door.cz * CELL;
        return {
          plan,
          group: null,
          items: new Set(),
          inside: new Set(),
          door: new THREE.Box3(new THREE.Vector3(x0, 0, z0), new THREE.Vector3(x0 + CELL, DOOR_H, z0 + CELL)).expandByScalar(0.25),
          ...doorway(layout, plan.door, 0, plan.zone),
        };
      }),
    [layout.floor],
  );

  // The front door, from the yard: out onto the yard, in onto the hall.
  const front = useMemo(() => (layout.yard ? doorway(layout, layout.yard.door, layout.yard.zone, 0) : null), [layout.floor]);

  useFrame(() => {
    const here = zoneAt(layout, player.x, player.z);
    // The view from where the player is now, not from the last frame's camera: the player's frame may run after this one.
    eye.set(player.x, EYE_H, player.z);
    look.setFromEuler(turn.set(player.pitch, player.yaw, 0, 'YXZ'));
    view.compose(eye, look, one).invert().premultiply(camera.projectionMatrix);
    frustum.setFromProjectionMatrix(view);
    let came = false;
    if (!culling.on) {
      for (const zr of zones) {
        if (zr.group) came = show(zr.group, true) || came;
        for (const o of zr.inside) came = show(o, true) || came;
        for (const it of zr.items) came = show(it.obj, true) || came;
      }
      if (came) shadowsStale.pending = true;
      return;
    }
    ahead.set(0, 0, -1).applyQuaternion(look);
    const fog = scene.fog as THREE.Fog | null;
    const fogFar = fog?.far ?? Infinity;
    const mine = zones.find((zr) => zr.plan.zone === here);
    const c = mine?.cell;
    const inDoor = Boolean(c && eye.x > c.x0 && eye.x < c.x1 && eye.z > c.z0 && eye.z < c.z1);
    // Seen from a room, everything else is through its own doorway first: both openings, or only the outer one from inside the doorway.
    const fromYard = front !== null && isYard(layout, here);
    const first: Seg[] = fromYard ? [front.outer, front.inner] : !mine ? [] : inDoor ? [mine.outer] : [mine.inner, mine.outer];
    for (const zr of zones) {
      const g = zr.group;
      if (!g) continue;
      if (zr === mine) {
        came = show(g, true) || came;
        for (const o of zr.inside) came = show(o, true) || came;
        for (const it of zr.items) came = show(it.obj, true) || came;
        continue;
      }
      const fogged = depthOf(zr.outer) > fogFar + FOG_SLACK;
      let seen = here >= 0 && !fogged && frustum.intersectsBox(zr.door);
      // Angles from the line to the doorway looked through first: the front door, the player's own, or this room's.
      const through = fromYard ? front : (mine ?? zr);
      const ref = inDoor
        ? through.out
        : { x: (through.outer[0][0] + through.outer[1][0]) / 2 - eye.x, z: (through.outer[0][1] + through.outer[1][1]) / 2 - eye.z };
      let lo = -Infinity;
      let hi = Infinity;
      const narrow = (seg: Seg) => {
        const [a, b] = span(seg, ref);
        lo = Math.max(lo, a);
        hi = Math.min(hi, b);
      };
      if (seen) {
        for (const seg of first) narrow(seg);
        narrow(zr.outer);
        seen = lo <= hi;
      }
      came = show(g, seen) || came;
      if (!seen) continue;
      // The room's inside: through its inner opening too.
      narrow(zr.inner);
      const inside = lo <= hi;
      for (const o of zr.inside) came = show(o, inside) || came;
      for (const it of zr.items) {
        if (!inside) {
          came = show(it.obj, false) || came;
          continue;
        }
        const d = Math.hypot(it.x - eye.x, it.z - eye.z);
        const a = angle(ref, it.x, it.z);
        const half = d <= it.r ? Math.PI : Math.asin(it.r / d);
        came = show(it.obj, a + half >= lo && a - half <= hi) || came;
      }
    }
    if (came) shadowsStale.pending = true;
  });

  return (
    <>
      {zones.map((zr) => (
        <group
          key={zr.plan.room.id}
          ref={(g) => {
            zr.group = g;
            culled(g);
          }}
        >
          <ZoneCtx.Provider value={zr}>{children(zr.plan.zone)}</ZoneCtx.Provider>
        </group>
      ))}
    </>
  );
}

/** True when `o` and everything above it is shown: a `useFrame` for something nobody can see can stop there. */
export function shown(o: THREE.Object3D | null): boolean {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
}
