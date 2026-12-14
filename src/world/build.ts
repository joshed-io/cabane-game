import { kinds } from '../../shared/kinds.mjs';
import { nearest, epsilon } from '../../shared/space.mjs';
import { CELL, PLAYER_R, poseAt, type Frame } from './layout';
import type { Place } from './schema';

export type Hand = { id?: string; kind: string; size: number; turn: number };
type Point = { x: number; y: number; z: number };
export function fits(frame: Frame, kind: string, p: Place, skip?: string) {
  if (!kinds[kind]!.surfaces.includes(p.surface)) return false;
  const free = nearest(frame.room, frame.room.widgets, kind, p, skip);
  return !!free && Math.hypot(free.x - p.x, free.y - p.y) <= epsilon;
}

const snap = (m: number) => Math.round(m * 10) / 10;

// Transform the sight line into the same local axes as poseAt. The first
// plane it exits is the surface under the reticle, even on the open plot.
export function preview(frame: Frame, origin: Point, direction: Point, hand: Hand) {
  const { room, angle, x0, z0 } = frame;
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const local = (x: number, z: number) => [x * c - z * s, -x * s - z * c] as const;
  const [u, v] = local(origin.x - x0, origin.z - z0);
  const [du, dv] = local(direction.x, direction.z);
  const w = room.width * CELL,
    d = room.depth * CELL;
  if (u < 0 || u > w || v < 0 || v > d) return null;
  const tx = Math.abs(du) < 1e-8 ? Infinity : ((du > 0 ? w : 0) - u) / du;
  const tz = Math.abs(dv) < 1e-8 ? Infinity : ((dv > 0 ? d : 0) - v) / dv;
  const ty = direction.y < 0 ? -origin.y / direction.y : Infinity;
  const t = Math.min(tx, tz, ty);
  if (!Number.isFinite(t)) return null;
  const a = u + t * du,
    b = v + t * dv;
  const surface = t === ty ? 'floor' : t === tx ? (du > 0 ? 'right' : 'left') : dv > 0 ? 'back' : 'front';
  const x = surface === 'front' ? w - a : surface === 'left' ? b : surface === 'right' ? d - b : a;
  const y = surface === 'floor' ? b : origin.y + t * direction.y;
  const { size, turn, kind, id } = hand;
  const place = { room: room.id, surface, x: snap(x), y: snap(y), size, turn };
  const pose = poseAt(frame, place);
  const allowed = kinds[kind]!.surfaces.includes(surface);
  const tooNear =
    surface === 'floor' && !['rug', 'flowers'].includes(kind) && Math.hypot(pose.x - origin.x, pose.z - origin.z) < PLAYER_R + 0.4 * size;
  const reason = !allowed
    ? 'Aim at the ' + (kinds[kind]!.surfaces.includes('floor') ? 'floor' : 'wall')
    : tooNear
      ? 'Step back'
      : !fits(frame, kind, place, id)
        ? 'No space here'
        : '';
  return { place, pose, reason };
}
