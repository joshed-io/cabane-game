import { kinds } from '../../shared/kinds.mjs';
import { check } from './schema.mjs';

const clamp = (x, min, max) => Math.max(min, Math.min(x, max));
const epsilon = 1e-8;
function halves(kind, { size, turn }) {
  const dims = kinds[kind].footprint.map((v) => (v * size) / 2);
  return turn % 2 ? dims.reverse() : dims;
}

// Expand obstacles by the new footprint. The closest legal centre is
// either at the requested x or along a vertical edge of one of these
// rectangles. At each x sweep the blocked y intervals in sorted order.
function nearest(room, things, kind, p, skip) {
  const floor = p.surface === 'floor';
  const width = 2 * (['left', 'right'].includes(p.surface) ? room.depth : room.width);
  const height = floor ? 2 * room.depth : 3;
  const [w, h] = halves(kind, p);
  if (w * 2 > width || h * 2 > height) return;
  const x0 = p.x ?? width / 2,
    y0 = p.y ?? height / 2;
  const blocks = [];
  for (const t of things) {
    const q = t.place;
    if (t.id === skip || q?.room !== room.id || q.surface !== p.surface) continue;
    const [a, b] = halves(t.kind, q);
    blocks.push([q.x - a - w, q.x + a + w, q.y - b - h, q.y + b + h]);
  }
  blocks.sort((a, b) => a[2] - b[2]);
  let best,
    distance = Infinity;
  for (const x of new Set([clamp(x0, w, width - w), ...blocks.flatMap((b) => b.slice(0, 2))])) {
    if (x < w - epsilon || x > width - w + epsilon || Math.abs(x - x0) > distance) continue;
    let low = h;
    function gap(high) {
      if (low > high + epsilon) return;
      const y = clamp(y0, low, high);
      const d = Math.hypot(x - x0, y - y0);
      if (d < distance) {
        best = { ...p, x, y };
        distance = d;
      }
    }
    for (const [left, right, bottom, top] of blocks) {
      if (x <= left + epsilon || x >= right - epsilon) continue;
      gap(Math.min(bottom, height - h));
      low = Math.max(low, top);
    }
    gap(height - h);
    if (distance < epsilon) break;
  }
  return best;
}
export function locate(room, things, kind, input, skip) {
  check(room, 'Choose a room id from get_world', 404);
  const { surfaces } = kinds[kind];
  const p = { room: room.id, surface: input.surface, x: input.x, y: input.y, size: input.size ?? 1, turn: input.turn ?? 0 };
  check((p.x === undefined) === (p.y === undefined), 'Send both x and y, or omit both');
  check(!p.surface || surfaces.includes(p.surface), 'For ' + kind + ' use ' + surfaces.join(' or '));
  check(!p.turn || surfaces.includes('floor'), 'Only floor things can turn');
  const order = p.surface ? [p.surface, ...surfaces.filter((s) => s !== p.surface)] : surfaces;
  for (const surface of order) {
    const spot = nearest(room, things, kind, { ...p, surface }, skip);
    if (!spot) continue;
    if ((p.surface && p.surface !== surface) || (p.x !== undefined && Math.hypot(spot.x - p.x, spot.y - p.y) > epsilon))
      check(false, 'Outside the room or overlapping. Try place ' + JSON.stringify(spot), 409);
    return spot;
  }
  check(false, 'No space. Reduce size or choose another room', 409);
}
