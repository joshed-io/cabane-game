import { kinds } from '../../shared/kinds.mjs';
import { check } from './schema.mjs';

import { nearest, epsilon, obstruction, wallBoxes } from '../../shared/space.mjs';
export function locate(room, things, kind, input, skip) {
  check(room, 'Choose a room id from get_world', 404);
  const { surfaces } = kinds[kind];
  const p = { room: room.id, surface: input.surface, x: input.x, y: input.y, size: input.size ?? 1, turn: input.turn ?? 0 };
  check((p.x === undefined) === (p.y === undefined), 'Send both x and y, or omit both');
  check(!p.surface || surfaces.includes(p.surface), 'For ' + kind + ' use ' + surfaces.join(' or '));
  check(!p.turn || surfaces.includes('floor'), 'Only floor things can turn');
  const reason = obstruction(room, kind, p);
  const boxes = wallBoxes(room, things);
  const order = p.surface ? [p.surface, ...surfaces.filter((s) => s !== p.surface)] : surfaces;
  for (const surface of order) {
    const spot = nearest(room, things, kind, { ...p, surface }, skip, boxes);
    if (!spot) continue;
    if ((p.surface && p.surface !== surface) || (p.x !== undefined && Math.hypot(spot.x - p.x, spot.y - p.y) > epsilon))
      check(false, (reason ? reason + '. ' : '') + 'Outside the room or overlapping. Try place ' + JSON.stringify(spot), 409);
    return spot;
  }
  check(false, (reason ? reason + '. ' : '') + 'No space. Reduce size or choose another room', 409);
}
