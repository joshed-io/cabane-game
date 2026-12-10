import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DemoSource, type DemoData } from '../source/demo';
import { appendLine, readText } from '../source/api';
import { CELL, ascii, blocked, buildLayout, slide, zoneAt } from './layout';
import { loadWorld } from './load';
import { MOUNT, normalizeRoom, normalizeWidget, type World } from './schema';

const demo = () => new DemoSource(JSON.parse(readFileSync('public/demo/workspace.json', 'utf8')) as DemoData);

const worldOf = (rooms: Array<{ name: string; widgets: unknown[] }>): World => ({
  version: 1,
  name: 'test',
  hall: [],
  warnings: [],
  rooms: rooms.map((r, i) => normalizeRoom(r, { id: `r${i}` })),
});

describe('schema', () => {
  it('keeps a widget it does not know, as a crate', () => {
    const t = normalizeWidget({ type: 'jukebox', label: 'Jukebox', tracks: [1] }, 'cellar', 0);
    expect(t.type).toBe('unknown');
    expect(t).toMatchObject({ originalType: 'jukebox', label: 'Jukebox', id: 'cellar/0-jukebox' });
  });

  it('turns a known type with missing fields into a crate, never throws', () => {
    for (const raw of [{ type: 'gauge' }, { type: 'flashcards', cards: [] }, { type: 'chalkboard' }, null, 7, 'x', { type: 'quiz', questions: [{ prompt: 'p', options: ['a'], answer: 0 }] }]) {
      expect(normalizeWidget(raw, 'r', 0).type).toBe('unknown');
    }
  });

  it('drops a quiz question whose answer is out of range', () => {
    const t = normalizeWidget({ type: 'quiz', questions: [{ prompt: 'a', options: ['x', 'y'], answer: 2 }, { prompt: 'b', options: ['x', 'y'], answer: 1 }] }, 'r', 0);
    expect(t.type === 'quiz' && t.questions.map((q) => q.prompt)).toEqual(['b']);
  });

  it('gives a room without a theme the same theme every time', () => {
    expect(normalizeRoom({}, { id: 'french' }).theme).toBe(normalizeRoom({}, { id: 'french' }).theme);
  });
});

describe('loadWorld on the demo workspace', () => {
  it('builds Cabane rooms, a file room and an inline room, in index order', async () => {
    const world = await loadWorld(demo());
    expect(world.name).toBe('Demo cabin');
    expect(world.rooms.map((r) => r.id)).toEqual(['reading', 'study', 'workshop', 'gallery', 'cellar']);
  });

  it('gives a room with no file its charter, chat, conversations and page', async () => {
    const reading = (await loadWorld(demo())).rooms.find((r) => r.id === 'reading')!;
    expect(reading.widgets.map((t) => t.type)).toEqual(['note', 'chalkboard', 'notebooks', 'page']);
    const notebooks = reading.widgets.find((t) => t.type === 'notebooks')!;
    expect(notebooks.type === 'notebooks' && notebooks.count).toBe(3);
  });

  it("puts a room file's widgets before the standard ones, with its theme", async () => {
    const study = (await loadWorld(demo())).rooms.find((r) => r.id === 'study')!;
    expect(study.theme).toBe('study');
    expect(study.widgets.map((t) => t.type)).toEqual(['flashcards', 'quiz', 'gauge', 'list', 'note', 'chalkboard', 'notebooks']);
  });

  it('hangs one painting per image in a gallery folder', async () => {
    const gallery = (await loadWorld(demo())).rooms.find((r) => r.id === 'gallery')!;
    const paintings = gallery.widgets.filter((t) => t.type === 'painting');
    expect(paintings).toHaveLength(8);
    expect(paintings[0]).toMatchObject({ image: '/pictures/harbour-grid.svg', title: 'harbour grid' });
  });

  it('says what it could not draw', async () => {
    const world = await loadWorld(demo());
    expect(world.warnings.some((w) => w.includes('jukebox'))).toBe(true);
  });

  it('puts a mailbox in the hall, counting what is waiting, and dates each room by its newest conversation', async () => {
    const world = await loadWorld(demo());
    expect(world.hall).toMatchObject([{ type: 'mailbox', id: 'hall/mailbox', count: 1 }]);
    expect(world.rooms.find((r) => r.id === 'reading')!.activeAt).toBe('2026-01-19T09:15:00.000Z');
    expect(world.rooms.find((r) => r.id === 'cellar')!.activeAt).toBeUndefined();
    const layout = buildLayout(world, world.hall);
    expect(layout.placements.find((p) => p.widget.id === 'hall/mailbox')).toMatchObject({ zone: 0, mount: 'wall' });
  });

  it('makes a room of every Cabane room when there is no index', async () => {
    const world = await loadWorld(demo(), { worldPath: '/nowhere/world.json' });
    expect(world.rooms.map((r) => r.id)).toEqual(['reading', 'study', 'workshop']);
    expect(world.name).toBe('Demo cabin');
  });
});

describe('layout', () => {
  it('places every widget of the demo, each in its own room, none inside a wall', async () => {
    const world = await loadWorld(demo());
    const layout = buildLayout(world);
    expect(layout.dropped).toEqual([]);
    const total = world.rooms.reduce((n, r) => n + r.widgets.length, 0);
    expect(layout.placements).toHaveLength(total);
    for (const p of layout.placements) {
      // A wall widget sits just inside its room, so the cell it's in is that room's.
      const inward = 0.3;
      const x = p.x + Math.sin(p.rotY) * inward;
      const z = p.z + Math.cos(p.rotY) * inward;
      expect(zoneAt(layout, p.mount === 'wall' ? x : p.x, p.mount === 'wall' ? z : p.z)).toBe(p.zone);
      expect(MOUNT[p.widget.type]).toBe(p.mount);
    }
    const spots = layout.placements.map((p) => `${p.x.toFixed(2)},${p.z.toFixed(2)},${p.rotY.toFixed(2)}`);
    expect(new Set(spots).size).toBe(spots.length);
  });

  it('lets the player walk from the spawn into every room', async () => {
    const layout = buildLayout(await loadWorld(demo()));
    expect(blocked(layout, layout.spawn.x, layout.spawn.z)).toBe(false);
    // Flood from the spawn cell over floor cells: every room's entry must be reached.
    const seen = new Uint8Array(layout.cols * layout.rows);
    const start = Math.floor(layout.spawn.z / CELL) * layout.cols + Math.floor(layout.spawn.x / CELL);
    const queue = [start];
    seen[start] = 1;
    while (queue.length) {
      const i = queue.pop()!;
      for (const j of [i - 1, i + 1, i - layout.cols, i + layout.cols]) {
        if (j >= 0 && j < seen.length && layout.floor[j] && !seen[j]) {
          seen[j] = 1;
          queue.push(j);
        }
      }
    }
    for (const plan of layout.plans) {
      expect(blocked(layout, plan.entry.x, plan.entry.z)).toBe(false);
      expect(seen[Math.floor(plan.entry.z / CELL) * layout.cols + Math.floor(plan.entry.x / CELL)]).toBe(1);
      expect(zoneAt(layout, plan.entry.x, plan.entry.z)).toBe(plan.zone);
    }
  });

  it('grows a room to fit what is in it, and drops only past the largest size', () => {
    const paintings = (n: number) => Array.from({ length: n }, (_, i) => ({ type: 'painting', image: `/p/${i}.png` }));
    const small = buildLayout(worldOf([{ name: 'a', widgets: paintings(3) }]));
    const big = buildLayout(worldOf([{ name: 'a', widgets: paintings(30) }]));
    expect(small.plans[0]!.w * small.plans[0]!.d).toBeLessThan(big.plans[0]!.w * big.plans[0]!.d);
    expect(big.dropped).toEqual([]);
    expect(buildLayout(worldOf([{ name: 'a', widgets: paintings(60) }])).dropped).toHaveLength(60 - 39);
  });

  it('stops the player at walls and furniture, and slides along them', async () => {
    const layout = buildLayout(await loadWorld(demo()));
    const { x, z } = layout.spawn;
    // Walking west from the spawn runs into the end of the hall.
    const west = slide(layout, x, z, -10, 0);
    expect(west.x).toBeGreaterThan(CELL);
    expect(west.x).toBeLessThan(x);
    // Pushing diagonally into that wall still moves along it.
    const diagonal = slide(layout, west.x, west.z, -1, 0.5);
    expect(diagonal.z).toBeGreaterThan(west.z);
    const table = layout.obstacles[0]!;
    expect(blocked(layout, table.x, table.z)).toBe(true);
  });

  it('draws an empty world as a hall with no rooms', () => {
    const layout = buildLayout({ version: 1, name: 'empty', rooms: [], hall: [], warnings: [] });
    expect(layout.plans).toEqual([]);
    expect(ascii(layout).split('\n')).toEqual(['######', '#....#', '#....#', '######']);
  });
});

describe('results', () => {
  it('appends a line to a results file, creating it when missing', async () => {
    const source = demo();
    await appendLine(source, '/rooms/study/reviews.csv', '2026-01-20,study/0-flashcards,la cabane,known');
    expect(await readText(source, '/rooms/study/reviews.csv')).toBe('date,widget,item,result\n2026-01-20,study/0-flashcards,la cabane,known\n');
    await appendLine(source, '/new/file.csv', 'a,b', 'x,y');
    expect(await readText(source, '/new/file.csv')).toBe('x,y\na,b\n');
  });
});
