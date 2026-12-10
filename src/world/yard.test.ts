import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { OUTSIDE, startFrom } from '../account/resume';
import { buildOutside } from '../game/house';
import { DemoSource, type DemoData } from '../source/demo';
import { CELL, GROUND, ascii, blocked, buildLayout, carryOver, cellCentre, outdoorness, slide, zoneAt, type Layout } from './layout';
import { loadWorld } from './load';
import { normalizeRoom, normalizeWidget, type World } from './schema';
import { resolveStyle } from './style';
import { resolveOutsideStyle, type Outside } from './outside';

const demo = () => new DemoSource(JSON.parse(readFileSync('public/demo/workspace.json', 'utf8')) as DemoData);
const hallStyle = resolveStyle(undefined, 'cabin');
const yard = (o: Partial<Outside> = {}): Outside => ({ style: resolveOutsideStyle({}, hallStyle), sky: 'clock', widgets: [], places: {}, ...o });
const worldOf = (rooms: Array<Record<string, unknown>>, hall: unknown[] = [], outside?: Outside): World => ({
  version: 2,
  name: 'test',
  hall: hall.map((w, i) => normalizeWidget(w, 'hall', i)),
  hallStyle,
  sources: [],
  warnings: [],
  levelFound: true,
  rooms: rooms.map((r, i) => normalizeRoom(r, { id: `r${i}` })),
  ...(outside ? { outside } : {}),
});

// A world of every sort of room, as laid out before the yard existed.
const quiz = { type: 'quiz', questions: [{ prompt: 'p', options: ['a', 'b'], answer: 0 }] };
const ROOMS = [
  { id: 'a', name: 'A', widgets: [{ type: 'board', pins: ['x'] }, { type: 'note', text: 'n', place: 'left' }, quiz], decor: ['window', 'plant', 'lamp', 'rug'] },
  { id: 'b', name: 'B', kind: 'gallery', widgets: [{ type: 'sign', text: 's' }, { type: 'sign', text: 't', size: 'large' }, { type: 'note', text: 'n' }] },
  { id: 'c', name: 'C', kind: 'study', widgets: [{ type: 'documents', files: [{ file: '/x.md' }] }, { type: 'documents', files: [{ file: '/y.md' }] }, { ...quiz, place: 'back' }], decor: ['bench'] },
  { id: 'd', name: 'D', widgets: [{ type: 'note', text: 'n' }] },
];
const HALL = [{ type: 'board', pins: ['y'] }, { type: 'sign', text: 'hi' }, { type: 'note', text: 'n', place: 'front' }];

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const digest = (l: Layout) =>
  createHash('sha256')
    .update(
      JSON.stringify({
        p: l.placements.map((p) => [p.widget.id, r3(p.x), r3(p.y), r3(p.z), r3(p.rotY), p.span]),
        d: l.props.map((p) => [p.key, r3(p.x), r3(p.z), r3(p.rotY)]),
        t: l.tables.map((t) => [t.key, r3(t.x), r3(t.z)]),
        o: l.obstacles.map((o) => [r3(o.x), r3(o.z), o.r]),
        s: l.spawn,
        pl: l.plans.map((p) => [p.x0, p.z0, p.w, p.d, p.door, p.entry, p.sign]),
      }),
    )
    .digest('hex');

/** Every cell the player can reach from the spawn, walking. */
function reach(layout: Layout): Uint8Array {
  const seen = new Uint8Array(layout.cols * layout.rows);
  const start = Math.floor(layout.spawn.z / CELL) * layout.cols + Math.floor(layout.spawn.x / CELL);
  const queue = [start];
  seen[start] = 1;
  while (queue.length) {
    const i = queue.pop()!;
    const cx = i % layout.cols;
    for (const j of [cx > 0 ? i - 1 : -1, cx < layout.cols - 1 ? i + 1 : -1, i - layout.cols, i + layout.cols]) {
      if (j >= 0 && j < seen.length && layout.floor[j] && !seen[j]) {
        seen[j] = 1;
        queue.push(j);
      }
    }
  }
  return seen;
}

describe('a level without outside', () => {
  it('is laid out exactly as before the yard: no front door, nothing new', () => {
    const layout = buildLayout(worldOf(ROOMS, HALL));
    expect(layout.yard).toBeUndefined();
    expect(ascii(layout)).toBe(
      ['#############', '########cccc#', '####aaa#cccc#', '####aaa#cccc#', '####aaa#cccc#', '#####+####+##', '#...........#', '#...........#', '######+###+##', '####bbbb#ddd#', '####bbbb#ddd#', '####bbbb#ddd#', '#############'].join('\n'),
    );
    // Taken from the code before the yard was added: every widget, prop, table and obstacle where it was.
    expect(digest(layout)).toBe('aa514548d5dbb1bf0b7882df87145aa629863560c0c072cf0dbe5535d177585f');
    expect(outdoorness(layout, layout.spawn.x, layout.spawn.z)).toBe(0);
    expect(buildOutside(layout)).toBeNull();
  });

  it('loads with no `outside`, and the demo without its yard is the cabin it was', async () => {
    const world = await loadWorld(demo().withFiles('No yard', { '/game/world.json': { rooms: [{ id: 'x', name: 'X' }] } }));
    expect(world.outside).toBeUndefined();
  });
});

describe('the yard', () => {
  const house = worldOf(ROOMS, HALL, yard());
  const layout = buildLayout(house);
  const y = layout.yard!;

  it('sets the house in a ring of yard, with a front door at the west end of the hall', () => {
    const plain = buildLayout(worldOf(ROOMS, HALL));
    expect(layout.cols).toBe(plain.cols + 6 + 3);
    expect(layout.rows).toBe(plain.rows + 3 + 3);
    expect(y.zone).toBe(ROOMS.length + 1);
    // The rooms keep their shapes, moved into the middle of the yard.
    expect(layout.plans.map((p) => [p.w, p.d, p.side])).toEqual(plain.plans.map((p) => [p.w, p.d, p.side]));
    expect(layout.plans[0]!.x0 - plain.plans[0]!.x0).toBe(6);
    // The door is a doorway in the house's west wall, in the hall's first row, and belongs to the hall.
    const d = y.door.cz * layout.cols + y.door.cx;
    expect(layout.door[d]).toBe(1);
    expect(layout.zone[d]).toBe(0);
    expect(y.door.cx).toBe(y.house.x0);
    expect(y.door.cz).toBe(layout.hall.cz0);
    // Before it, a porch three cells wide, then a path to the gate at the west edge.
    expect(y.porch).toMatchObject({ x0: y.house.x0 - 2, z0: y.door.cz - 1, w: 3, d: 2 });
    expect(y.gate).toEqual({ cx: 0, cz: y.door.cz });
    for (let cx = 0; cx < y.porch.x0; cx++) expect(y.ground[y.door.cz * layout.cols + cx]).toBe(GROUND.path);
    expect(y.ground[y.door.cz * layout.cols + y.house.x0 - 1]).toBe(GROUND.porch);
    // The yard pictured: the path runs from the gate (`=`) to the porch (`_`) and the door (`+`).
    const doorLine = ascii(layout).split('\n')[y.door.cz]!;
    expect(doorLine.slice(0, y.house.x0 + 2)).toBe('====__+.');
    // The welcome note's end of the hall keeps one face; the other is the door.
    expect(layout.placements.some((p) => p.widget.id === 'hall/2-note')).toBe(true);
  });

  it('still starts a walk in the hall, and the player can walk out of the front door to the gate', () => {
    expect(zoneAt(layout, layout.spawn.x, layout.spawn.z)).toBe(0);
    expect(layout.spawn.yaw).toBe(-Math.PI / 2);
    const seen = reach(layout);
    expect(seen[y.gate.cz * layout.cols + y.gate.cx]).toBe(1);
    for (const plan of layout.plans) expect(seen[Math.floor(plan.entry.z / CELL) * layout.cols + Math.floor(plan.entry.x / CELL)]).toBe(1);
    // Walking west along the door's row from just inside the hall ends at the fence.
    const start = { x: cellCentre(y.door.cx + 1), z: cellCentre(y.door.cz) };
    const out = slide(layout, start.x, start.z, -100, 0);
    expect(out.x).toBeLessThan(CELL);
    expect(zoneAt(layout, out.x, out.z)).toBe(y.zone);
    // The fence is the grid's edge: nobody walks past it, or through the house.
    expect(blocked(layout, -0.1, cellCentre(y.door.cz))).toBe(true);
    expect(blocked(layout, cellCentre(y.house.x0), cellCentre(y.house.z0))).toBe(true);
    expect(blocked(layout, y.entry.x, y.entry.z)).toBe(false);
  });

  it('lights the yard with a lamp on the porch and posts along the path, which the player walks round', () => {
    expect(y.lamps[0]!.kind).toBe('porch');
    const posts = y.lamps.filter((l) => l.kind === 'post');
    expect(posts.length).toBeGreaterThan(0);
    for (const p of posts) expect(blocked(layout, p.x, p.z)).toBe(true);
  });

  it('is outside where the light changes: 0 in the hall, 1 in the yard, between across the door', () => {
    expect(outdoorness(layout, layout.spawn.x + CELL * 3, layout.spawn.z)).toBe(0);
    expect(outdoorness(layout, y.entry.x, y.entry.z)).toBe(1);
    const mid = outdoorness(layout, cellCentre(y.door.cx), cellCentre(y.door.cz));
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    expect(outdoorness(layout, layout.plans[0]!.entry.x, layout.plans[0]!.entry.z)).toBe(0);
  });

  it('builds the outside in a few pieces, with walls, a roof and a fence, and nothing out of place', () => {
    const p = buildOutside(layout)!;
    for (const m of Object.values(p)) {
      expect(m.positions.every(Number.isFinite)).toBe(true);
      expect(m.indices.length % 3).toBe(0);
    }
    expect(p.walls.empty).toBe(false);
    expect(p.roof.empty).toBe(false);
    expect(p.plain.colors.length).toBe(p.plain.positions.length);
    // No outer wall is drawn inside the house: every wall quad is on the house's outline.
    const [x0, x1, z0, z1] = [y.house.x0 * CELL, y.house.x1 * CELL, y.house.z0 * CELL, y.house.z1 * CELL];
    for (let i = 0; i < p.walls.positions.length; i += 3) {
      const [x, , z] = p.walls.positions.slice(i, i + 3) as [number, number, number];
      expect(x === x0 || x === x1 || z === z0 || z === z1).toBe(true);
    }
    // A yard with no fence still has its gate.
    const open = buildOutside(buildLayout(worldOf(ROOMS, HALL, yard({ style: resolveOutsideStyle({ fence: 'none' }, hallStyle) }))))!;
    expect(open.plain.empty).toBe(false);
  });

  it('keeps a player in the yard where they stood when the level is redrawn, and the yard is gone when the level drops it', () => {
    const at = { x: y.entry.x - 2, z: y.entry.z + 1.5, yaw: 0.4 };
    const bigger = buildLayout(worldOf([...ROOMS, { id: 'e', name: 'E', widgets: Array.from({ length: 12 }, (_, i) => ({ type: 'note', text: String(i) })) }], HALL, yard()));
    const kept = carryOver(layout, bigger, at)!;
    expect(zoneAt(bigger, kept.x, kept.z)).toBe(bigger.yard!.zone);
    expect(kept.x - bigger.yard!.entry.x).toBeCloseTo(at.x - y.entry.x);
    expect(carryOver(layout, buildLayout(worldOf(ROOMS, HALL)), at)).toBeNull();
  });

  it('brings a player who left from the yard back to the yard', () => {
    const at = { x: y.entry.x - 2, z: y.entry.z + 1.5 };
    const saved = { v: 1 as const, room: OUTSIDE, roomName: 'outside', x: at.x, z: at.z, yaw: 1, pitch: 0 };
    expect(startFrom(saved)!(layout)).toEqual({ ...at, yaw: 1, pitch: 0 });
    // A spot the yard no longer has: the path, facing the house.
    expect(startFrom({ ...saved, x: -50 })!(layout)).toEqual({ ...y.entry, pitch: 0 });
    // A level that dropped its yard opens in the hall.
    expect(startFrom(saved)!(buildLayout(worldOf(ROOMS, HALL)))).toBeNull();
  });
});

describe('outside in the level', () => {
  it('reads the yard’s look, its sky and its widgets, and says what it could not use', async () => {
    const world = await loadWorld(
      demo().withFiles('Yard', {
        '/game/world.json': {
          rooms: [],
          outside: { style: { fence: 'hedge', roof: 'tin', roofColour: '#112233', ground: 'lava' }, sky: 'noon', weather: 'rain', widgets: [{ type: 'sign', id: 'hello', text: 'Hi', place: 'gate' }, { type: 'note', text: 'n', place: 'attic' }] },
        },
      }),
    );
    const o = world.outside!;
    expect(o.style).toMatchObject({ fence: 'hedge', roof: 'tin', roofColour: '#112233', ground: 'grass', house: 'logs' });
    expect(o.sky).toBe('clock');
    expect(o.widgets.map((w) => w.id)).toEqual(['outside/hello', 'outside/1-note']);
    expect(o.places).toEqual({ 'outside/hello': 'gate' });
    expect(world.warnings.join('\n')).toMatch(/sky "noon"[\s\S]*weather[\s\S]*"attic"/);
  });

  it('gives the demo a yard to walk with no account', async () => {
    const world = await loadWorld(demo());
    expect(world.outside).toBeDefined();
    const layout = buildLayout(world);
    expect(layout.yard).toBeDefined();
    expect(reach(layout)[layout.yard!.gate.cz * layout.cols]).toBe(1);
  });
});
