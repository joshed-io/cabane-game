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
const yard = (o: Partial<Outside> = {}): Outside => ({ style: resolveOutsideStyle({}, hallStyle), sky: 'clock', widgets: [], places: {}, decor: [], ...o });
const worldOf = (rooms: Array<Record<string, unknown>>, hall: unknown[] = [], outside?: Outside): World => ({
  version: 2,
  name: 'test',
  hall: hall.map((w, i) => normalizeWidget(w, 'hall', i)),
  hallStyle,
  sources: [],
  warnings: [],
  levelFound: true,
  level: { path: '/game/world.json', state: 'found' },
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

describe('things in the yard', () => {
  const w = (o: Record<string, unknown>) => o;
  const load = async (outside: Record<string, unknown>, rooms: unknown[] = ROOMS) => loadWorld(demo().withFiles('Yard', { '/game/world.json': { hall: { widgets: HALL }, rooms, outside } }));
  const sign = (id: string, place?: string) => w({ type: 'sign', id, text: id, ...(place ? { place } : {}) });

  it('hangs each widget where it asked: on the house by the porch, on stands by the gate and the path, on the sides and the back', async () => {
    const world = await load({ widgets: [sign('p', 'porch'), sign('g', 'gate'), sign('a', 'path'), sign('f', 'front'), sign('l', 'left'), sign('r', 'right'), sign('b', 'back'), sign('any')] });
    const layout = buildLayout(world);
    const y = layout.yard!;
    expect(layout.notes).toEqual([]);
    const at = (id: string) => layout.placements.find((p) => p.widget.id === `outside/${id}`)!;
    for (const id of ['p', 'g', 'a', 'f', 'l', 'r', 'b']) expect(y.placed[`outside/${id}`], id).toBe({ p: 'porch', g: 'gate', a: 'path', f: 'front', l: 'left', r: 'right', b: 'back' }[id]);
    // The porch's is on the house's front wall, beside the door, facing out of it (west).
    expect(at('p').x).toBeCloseTo(y.house.x0 * CELL - 0.04);
    expect(Math.abs(Math.floor(at('p').z / CELL) - y.door.cz)).toBe(1);
    expect(at('p').rotY).toBeCloseTo(-Math.PI / 2);
    // The gate's stands by the fence beside the gate, facing into the yard; the path's beside the path, facing it.
    expect(at('g').x).toBeLessThan(CELL / 2);
    expect(at('g').rotY).toBeCloseTo(Math.PI / 2);
    expect(Math.abs(at('a').z - cellCentre(y.door.cz))).toBeCloseTo(CELL / 2 + 0.3);
    // A widget that asks for nothing goes first to the porch.
    expect(y.placed['outside/any']).toBe('porch');
    // What isn't on the house stands on a stand, which the player walks round.
    const stood = y.stands.map((s) => s.key).sort();
    expect(stood).toEqual(['outside/a', 'outside/g']);
    for (const s of y.stands) expect(blocked(layout, s.x, s.z)).toBe(true);
    // Every one can be stood in front of, outside, and reached from the hall.
    const seen = reach(layout);
    for (const p of layout.placements.filter((pl) => pl.zone === y.zone)) {
      const sx = p.x + Math.sin(p.rotY) * 1.9;
      const sz = p.z + Math.cos(p.rotY) * 1.9;
      expect(zoneAt(layout, sx, sz), p.widget.id).toBe(y.zone);
      expect(blocked(layout, sx, sz), p.widget.id).toBe(false);
      expect(seen[Math.floor(sz / CELL) * layout.cols + Math.floor(sx / CELL)], p.widget.id).toBe(1);
    }
  });

  it('stands floor widgets on the grass, clear of the path and facing it, and things for a table on a garden table', async () => {
    const world = await load({ widgets: [w({ ...quiz, id: 'q' }), w({ ...quiz, id: 'q2', place: 'left' }), w({ type: 'documents', id: 'd', files: ['/a.md'] })] });
    const layout = buildLayout(world);
    const y = layout.yard!;
    expect(layout.notes).toEqual([]);
    const q = layout.placements.find((p) => p.widget.id === 'outside/q')!;
    const cell = Math.floor(q.z / CELL) * layout.cols + Math.floor(q.x / CELL);
    expect(y.ground[cell]).toBe(GROUND.grass);
    expect(Math.abs(Math.floor(q.z / CELL) - y.door.cz)).toBe(1);
    // Facing the path: its front, +z turned by rotY, points at the door's row.
    expect(Math.sign(Math.cos(q.rotY))).toBe(Math.sign(cellCentre(y.door.cz) - q.z));
    const q2 = layout.placements.find((p) => p.widget.id === 'outside/q2')!;
    expect(q2.z).toBeLessThan(y.house.z0 * CELL);
    expect(y.placed['outside/q2']).toBe('left');
    expect(layout.tables.filter((t) => t.zone === y.zone)).toHaveLength(1);
    expect(layout.placements.find((p) => p.widget.id === 'outside/d')!.mount).toBe('table');
  });

  it('grows the yard until everything has the place it asked for, and says so past the largest', async () => {
    const few = buildLayout(await load({ widgets: [sign('a', 'back')] }));
    const many = buildLayout(await load({ widgets: Array.from({ length: 34 }, (_, i) => sign(`b${i}`, 'back')) }));
    expect(many.notes).toEqual([]);
    expect(many.rows).toBeGreaterThan(few.rows);
    // The porch is the size the house makes it: more than it holds go elsewhere, and the yard doesn't grow for them.
    const porch = buildLayout(await load({ widgets: Array.from({ length: 4 }, (_, i) => sign(`p${i}`, 'porch')) }));
    expect(porch.cols).toBe(few.cols);
    const lots = buildLayout(await load({ widgets: Array.from({ length: 30 }, (_, i) => w({ ...quiz, id: `q${i}`, place: 'porch' })) }));
    expect(lots.notes.some((n) => n.includes("couldn't go where it asked (porch)"))).toBe(true);
    expect(lots.dropped.filter((d) => d.id.startsWith('outside/'))).toEqual([]);
  });

  it('plants trees, hedges, flowers and rocks, adds a lamp for a lamp post, and leaves out what belongs in a room', async () => {
    const world = await load(
      { decor: ['tree', { type: 'tree', place: 'back' }, { type: 'hedge', place: 'left' }, { type: 'flowers', place: 'porch', colour: '#ff0000' }, 'rock', 'lamppost', 'bench', 'plant', 'rug', 'window', 'unicorn'] },
      [...ROOMS, { id: 'e', name: 'E', decor: ['tree', 'plant'] }],
    );
    expect(world.outside!.decor.map((d) => d.decor.type)).toEqual(['tree', 'tree', 'hedge', 'flowers', 'rock', 'lamppost', 'bench', 'plant']);
    const said = world.warnings.join('\n');
    expect(said).toContain('rug, which only goes in a room');
    expect(said).toContain('window, which only goes in a room');
    expect(said).toContain('unicorn');
    expect(said).toContain('"E" asks for a tree, which only goes outside');
    const layout = buildLayout(world);
    const y = layout.yard!;
    expect(layout.notes).toEqual([]);
    const props = layout.props.filter((p) => p.zone === y.zone);
    expect(props.map((p) => p.decor.type)).toEqual(['tree', 'tree', 'hedge', 'flowers', 'rock', 'lamppost', 'bench', 'plant']);
    const prop = (type: string, n = 0) => props.filter((p) => p.decor.type === type)[n]!;
    expect(prop('tree', 1).x).toBeGreaterThan(y.house.x1 * CELL);
    expect(prop('hedge').z).toBeLessThan(CELL);
    expect(prop('flowers').x).toBeCloseTo(y.house.x0 * CELL - 0.42);
    expect(y.lamps.filter((l) => l.kind === 'post').length).toBe(buildLayout(await load({})).yard!.lamps.filter((l) => l.kind === 'post').length + 1);
    // Nothing stands on the path or in the way of the door, and the gate can still be reached.
    for (const p of props) expect(y.ground[Math.floor(p.z / CELL) * layout.cols + Math.floor(p.x / CELL)], p.key).not.toBe(GROUND.path);
    expect(reach(layout)[y.gate.cz * layout.cols]).toBe(1);
    const built = buildOutside(layout)!;
    expect(built.plain.positions.every(Number.isFinite)).toBe(true);
  });
});

describe('attention, seen from outside', () => {
  const flagged = (rooms: Array<Record<string, unknown>>, i: number) => rooms.map((r, k) => (k === i ? { ...r, widgets: [...(r.widgets as unknown[]), { type: 'note', text: 'x', attention: 'Look' }] } : r));

  it('gives each room a window on its side of the house, lit when something in it needs attention', () => {
    const layout = buildLayout(worldOf(flagged(ROOMS, 2), [], yard()));
    const y = layout.yard!;
    expect(y.windows.map((w) => w.zone)).toEqual(layout.plans.map((p) => p.zone));
    expect(y.windows.map((w) => w.lit)).toEqual([false, false, true, false]);
    for (const w of y.windows) {
      const plan = layout.plans[w.zone - 1]!;
      expect(w.z).toBe((plan.side === 'north' ? y.house.z0 : y.house.z1) * CELL);
      expect(w.x).toBe(cellCentre(plan.door.cx));
    }
    // Nothing hangs over a window.
    const onWindow = layout.placements.filter((p) => p.zone === y.zone && y.windows.some((w) => Math.abs(w.x - p.x) < 0.1 && Math.abs(w.z - p.z) < 0.1));
    expect(onWindow).toEqual([]);
  });

  it('lights the lantern by the front door when anything inside needs attention, and not for what is outside', () => {
    expect(buildLayout(worldOf(ROOMS, HALL, yard())).yard!.lantern).toBe(false);
    expect(buildLayout(worldOf(flagged(ROOMS, 0), HALL, yard())).yard!.lantern).toBe(true);
    expect(buildLayout(worldOf(ROOMS, [{ type: 'sign', text: 'x', attention: true }], yard())).yard!.lantern).toBe(true);
    const outside = yard({ widgets: [normalizeWidget({ type: 'sign', id: 's', text: 'x', attention: 'Out here' }, 'outside', 0)] });
    const layout = buildLayout(worldOf(ROOMS, HALL, outside));
    expect(layout.yard!.lantern).toBe(false);
    // The flag outside is on the widget itself, and the map says where in the yard it is.
    expect(layout.yard!.placed['outside/s']).toBe('porch');
  });
});
