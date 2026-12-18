import { kinds } from './kinds.mjs';
const clamp = (x, min, max) => Math.max(min, Math.min(x, max));
export const epsilon = 1e-8;
function halves(kind, { size, turn }, footprint = kinds[kind].footprint) {
  const dims = footprint.map((v) => (v * size) / 2);
  return turn % 2 ? dims.reverse() : dims;
}

// Inputs in display order. Cell indices here start at the inside of the
// front wall. Door intervals are in metres as seen facing each wall.
export function spaces(rooms) {
  const hall = rooms.find(r => r.kind === 'hall');
  const foyer = hall.depth;
  const cursor = { north: foyer, south: foyer };
  const doors = [['front', hall.width * 2 - 2]];
  const plan = new Map();
  for (const r of rooms) {
    if (r.kind === 'hall') continue;
    if (r.kind === 'yard') {
      plan.set(r.id, { ...r, doors: [] });
      continue;
    }
    const side = cursor.north <= cursor.south ? 'north' : 'south';
    const start = cursor[side];
    cursor[side] += r.width + 1;
    const cell = Math.floor(r.width / 2);
    const north = side === 'north';
    doors.push(north ? ['left', 2 * (start + cell)] : ['right', 2 * (foyer - start - cell - 1)]);
    plan.set(r.id, { ...r, side, start, doors: [['front', 2 * (north ? r.width - cell - 1 : cell)]] });
  }
  plan.set(hall.id, { ...hall, doors, len: Math.max(foyer + 2, cursor.north - 1, cursor.south - 1) });
  return plan;
}

// Reserve the whole bay (including the room label) and a metre of
// approach on the floor. Right-wall x keeps its original foyer origin.
function openings(room, p, w, h) {
  const width = 2 * room.width;
  const result = [];
  for (const [wall, x] of room.doors ?? []) {
    if (p.surface === wall) result.push([x-w, x+2+w, -h, 3+h]);
    if (p.surface !== 'floor') continue;
    if (wall === 'front') result.push([width-x-2-w, width-x+w, -h, 1+h]);
    if (wall === 'left') result.push([-w, 1+w, x-h, x+2+h]);
    if (wall === 'right') result.push([width-1-w, width+w, room.depth*2-x-2-h, room.depth*2-x+h]);
  }
  return result;
}

export function obstruction(room, kind, p) {
  if (room.kind === 'hall' && p.surface === 'back') return 'No wall here';
  if (p.surface === 'end' && room.kind !== 'hall') return 'No wall here';
  const [w,h] = halves(kind,p);
  if (openings(room,p,w,h).some(([a,b,c,d]) => p.x > a+epsilon && p.x < b-epsilon && p.y > c+epsilon && p.y < d-epsilon))
    return p.surface === 'floor' ? 'Keep doorway clear' : 'No wall here';
  return '';
}

// Expand obstacles by the new footprint. The closest legal centre is
// either at the requested x or along a vertical edge of one of these
// rectangles. At each x sweep the blocked y intervals in sorted order.
export function nearest(room, things, kind, p, skip, boxes, dims) {
  const floor = p.surface === 'floor';
  if ((room.kind === 'hall' && p.surface === 'back') || (p.surface === 'end' && room.kind !== 'hall')) return;
  const depth = room.len ?? room.depth;
  const min = p.surface === 'right' ? 2 * (room.depth - depth) : 0;
  const width = 2 * (['left', 'right'].includes(p.surface) ? depth : room.width);
  const height = floor ? 2 * depth : 3;
  const [w, h] = halves(kind, p, dims);
  if (w * 2 > width || h * 2 > height) return;
  const x0 = p.x ?? min + width / 2,
    y0 = p.y ?? height / 2;
  const blocks = openings(room, p, w, h);
  for (const t of things) {
    const q = t.place;
    if (t.id === skip || q?.room !== room.id || q.surface !== p.surface) continue;
    const [a, b] = halves(t.kind, q, boxes?.get(t.id));
    blocks.push([q.x - a - w, q.x + a + w, q.y - b - h, q.y + b + h]);
  }
  // Growth only asks whether the exact centre is free. Skip the search
  // for alternative positions, including on crowded walls during a carry.
  if (dims) {
    if (x0 < min + w - epsilon || x0 > min + width - w + epsilon || y0 < h - epsilon || y0 > height - h + epsilon) return;
    if (blocks.some(([a,b,c,d]) => x0 > a+epsilon && x0 < b-epsilon && y0 > c+epsilon && y0 < d-epsilon)) return;
    return p;
  }
  blocks.sort((a, b) => a[2] - b[2]);
  let best,
    distance = Infinity;
  for (const x of new Set([clamp(x0, min + w, min + width - w), ...blocks.flatMap((b) => b.slice(0, 2))])) {
    if (x < min + w - epsilon || x > min + width - w + epsilon || Math.abs(x - x0) > distance) continue;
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

// A face can spend spare wall space, never a neighbour's base footprint.
// Score a bounded prefix identically without a browser font on the server.
const boards = [[1.4, 1], [2, 1.2], [2.6, 1.6], [3.2, 2.1]];
const paper = [[1.4, 1], [1.4, 1.35], [1.55, 1.7], [1.8, 2.1]];
const clips = [[1.5, 1.3], [1.7, 1.55], [1.9, 1.85], [2.1, 2.1]];
// The clipboard and the plain list both grow with their rows.
export const sheet = (kind) => kind === 'checklist' || kind === 'list';
export function clipTier(count) {
  return count > 6 ? 3 : count > 4 ? 2 : count > 2 ? 1 : 0;
}
export function faceTier(text = '') {
  const lines = text.slice(0, 512).split(/\r?\n/);
  const score = lines.reduce((n, line) => n + Math.max(line.length, 16) + (/^#/.test(line) ? 12 : 0), 0);
  return score <= 44 && lines.length <= 2 ? 0 : score <= 80 ? 1 : score <= 145 ? 2 : 3;
}

// Resolve competing claims in stable id order, independent of fetch order.
// Derived dimensions stay out of both the place and the stored thing.
export function wallBoxes(room, things) {
  const local = things.filter(t => t.place.room === room.id && t.place.surface !== 'floor');
  const boxes = new Map();
  for (const t of local.sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) {
    const clip = sheet(t.kind);
    if (t.kind === 'card' || (!clip && kinds[t.kind].shape !== 'words')) continue;
    const steps = clip ? clips : t.kind === 'note' ? paper : boards;
    const p = t.place;
    for (let i = clip ? clipTier(t.itemCount ?? t.content?.items?.length) : faceTier(t.content?.text); i > 0; i--) {
      const dims = steps[i];
      const spot = nearest(room, local, t.kind, p, t.id, boxes, dims);
      if (spot && Math.hypot(spot.x - p.x, spot.y - p.y) <= epsilon) {
        boxes.set(t.id, dims);
        break;
      }
    }
  }
  return boxes;
}
