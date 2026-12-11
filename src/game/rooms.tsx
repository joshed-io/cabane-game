import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { CELL, DOOR_H, EYE_H, isYard, zoneAt, type Layout, type RoomPlan } from '../world/layout';
import { player } from './store';

// What isn't seen isn't visited. three.js leaves out what's outside the view,
// but not what's behind a wall, and it walks every object every frame to update
// its matrix. So each room is a group, drawn only when the player is in it or
// sees into it through its door; and seen through a door, each thing in it is
// drawn only when it's in line with the doorway. A hidden group is skipped
// whole: not drawn, not shadowed, and not visited for its matrices.
//
// The hall's things are always drawn and the yard's follow `Outdoors`; this is
// for the rooms, which are where a cabin grows.

/** Beyond this, a room seen through its door is lost in the fog (`INSIDE.fogFar` in outside.tsx). */
const SEE_FAR = 44;

/** Off draws every room and everything in it, for comparing the picture with and without culling (`__wc.cull`). */
export const culling = { on: true };

/** Set when something comes into view: what was hidden cast no shadow, so `Lamps` (Scene.tsx) draws the shadows again soon. */
export const shadowsStale = { pending: false };

type ItemRec = { obj: THREE.Object3D; x: number; z: number; r: number };
type ZoneRec = { plan: RoomPlan; group: THREE.Group | null; items: Set<ItemRec>; door: THREE.Box3; corners: Array<[number, number]> };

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

/** The angles a door's cell spans from the eye, from the line `ref`. */
function span(corners: Array<[number, number]>, ref: { x: number; z: number }): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const [x, z] of corners) {
    const a = angle(ref, x, z);
    lo = Math.min(lo, a);
    hi = Math.max(hi, a);
  }
  return [lo, hi];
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
  const zones = useMemo<ZoneRec[]>(
    () =>
      layout.plans.map((plan) => {
        const x0 = plan.door.cx * CELL;
        const z0 = plan.door.cz * CELL;
        return {
          plan,
          group: null,
          items: new Set(),
          door: new THREE.Box3(new THREE.Vector3(x0, 0, z0), new THREE.Vector3(x0 + CELL, DOOR_H, z0 + CELL)).expandByScalar(0.25),
          corners: [
            [x0, z0],
            [x0 + CELL, z0],
            [x0, z0 + CELL],
            [x0 + CELL, z0 + CELL],
          ],
        };
      }),
    [layout],
  );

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
        for (const it of zr.items) came = show(it.obj, true) || came;
      }
      if (came) shadowsStale.pending = true;
      return;
    }
    // From inside a room, everything else is seen through its own doorway too.
    const mine = zones.find((zr) => zr.plan.zone === here);
    const inDoor = mine && eye.x > mine.corners[0]![0] && eye.x < mine.corners[3]![0] && eye.z > mine.corners[0]![1] && eye.z < mine.corners[3]![1];
    for (const zr of zones) {
      const g = zr.group;
      if (!g) continue;
      if (zr === mine) {
        came = show(g, true) || came;
        for (const it of zr.items) came = show(it.obj, true) || came;
        continue;
      }
      let seen = here >= 0 && !isYard(layout, here) && zr.door.distanceToPoint(eye) < SEE_FAR && frustum.intersectsBox(zr.door);
      // Angles are measured from the line to the door looked through first: the player's own when in a room, else this room's.
      const through = mine && !inDoor ? mine : zr;
      const ref = { x: through.corners[0]![0] + CELL / 2 - eye.x, z: through.corners[0]![1] + CELL / 2 - eye.z };
      let lo = -Infinity;
      let hi = Infinity;
      if (seen) {
        for (const door of mine && !inDoor ? [mine, zr] : [zr]) {
          const [a, b] = span(door.corners, ref);
          lo = Math.max(lo, a);
          hi = Math.min(hi, b);
        }
        seen = lo <= hi;
      }
      came = show(g, seen) || came;
      if (!seen) continue;
      for (const it of zr.items) {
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
