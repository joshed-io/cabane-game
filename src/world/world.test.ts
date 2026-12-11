import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DemoSource, type DemoData } from '../source/demo';
import { appendLine, readText } from '../source/api';
import { CELL, ascii, blocked, buildLayout, carryOver, slide, wallOf, zoneAt } from './layout';
import { levelStamp, loadWorld } from './load';
import { levelNotice } from './notice';
import { attentionOf, normalizeRoom, normalizeWidget, specOf, spanOf, type World } from './schema';
import type { OpCall, OpResult, Source } from '../source/types';
import { allDefs, defOf } from '../widgets/registry';
import { showroomLevel } from '../widgets/showroom';
import { TABLE } from './layout';
import { resolveStyle } from './style';

const demo = () => new DemoSource(JSON.parse(readFileSync('public/demo/workspace.json', 'utf8')) as DemoData);

const worldOf = (rooms: Array<Record<string, unknown>>, hall: unknown[] = []): World => ({
  version: 2,
  name: 'test',
  hall: hall.map((w, i) => normalizeWidget(w, 'hall', i)),
  hallStyle: resolveStyle(undefined, 'cabin'),
  sources: [],
  warnings: [],
  levelFound: true,
  level: { path: '/game/world.json', state: 'found' },
  rooms: rooms.map((r, i) => normalizeRoom(r, { id: `r${i}` })),
});

describe('schema', () => {
  it('keeps a widget it does not know, as a crate', () => {
    const t = normalizeWidget({ type: 'jukebox', label: 'Jukebox', tracks: [1] }, 'cellar', 0);
    expect(t.type).toBe('unknown');
    expect(t).toMatchObject({ originalType: 'jukebox', label: 'Jukebox', id: 'cellar/0-jukebox' });
  });

  it('turns a known type with missing fields into a crate, never throws', () => {
    const bad = [{ type: 'gauge' }, { type: 'flashcards', cards: [] }, { type: 'chalkboard' }, { type: 'chalkboard', chat: { room: 'french' } }, { type: 'notebooks', conversations: { room: 'x' } }, null, 7, 'x', { type: 'quiz', questions: [{ prompt: 'p', options: ['a'], answer: 0 }] }, { type: 'board' }, { type: 'chart', values: [1] }, { type: 'documents' }];
    for (const raw of bad) expect(normalizeWidget(raw, 'r', 0).type).toBe('unknown');
  });

  it('drops a quiz question whose answer is out of range', () => {
    const t = normalizeWidget({ type: 'quiz', questions: [{ prompt: 'a', options: ['x', 'y'], answer: 2 }, { prompt: 'b', options: ['x', 'y'], answer: 1 }] }, 'r', 0);
    expect(t.type === 'quiz' && (t.questions as Array<{ prompt: string }>).map((q) => q.prompt)).toEqual(['b']);
  });

  it('reads a board: a bare string is a post-it, `done` makes a todo, an image alone a photo', () => {
    const t = normalizeWidget({ type: 'board', pins: ['Buy oak', { text: 'Call', done: false, due: '2026-12-24', urgent: true }, { image: '/a.png' }, { text: 'x', due: 'soon' }, {}, 4] }, 'r', 0);
    if (t.type !== 'board') throw new Error('not a board');
    const pins = t.pins as Array<Record<string, unknown>>;
    expect(pins.map((p) => p.kind)).toEqual(['note', 'todo', 'photo', 'note']);
    expect(pins[1]).toMatchObject({ text: 'Call', done: false, due: '2026-12-24', urgent: true });
    expect(pins[3]!.due).toBeUndefined();
    expect(spanOf(t)).toBe(2);
    expect(spanOf({ ...t, size: 'small' })).toBe(1);
  });

  it('reads a sign, and still reads the old `sign` that pointed at a file as a note', () => {
    const s = normalizeWidget({ type: 'sign', text: 'Mind your head\nLow beams, and a rather long warning about them', look: 'chalk', colour: '#22AA33', size: 'large' }, 'r', 0);
    expect(s).toMatchObject({ type: 'sign', look: 'chalk', colour: '#22aa33', label: 'Mind your head Low beams, and …' });
    expect(spanOf(s)).toBe(2);
    expect(normalizeWidget({ type: 'sign', text: 'Hello', look: 'laser' }, 'r', 0)).toMatchObject({ type: 'sign', look: 'plaque', label: 'Hello' });
    expect(spanOf(normalizeWidget({ type: 'sign', text: 'Hello' }, 'r', 0))).toBe(1);
    expect(normalizeWidget({ type: 'sign', title: 'Rules', file: '/rules.md' }, 'r', 0)).toMatchObject({ type: 'note', file: '/rules.md' });
    expect(normalizeWidget({ type: 'sign' }, 'r', 0).type).toBe('unknown');
  });

  it('reads a chart from values or from points', () => {
    const a = normalizeWidget({ type: 'chart', values: [1, 2, 'x', 3], labels: ['a', 'b', 'c'] }, 'r', 0);
    const b = normalizeWidget({ type: 'chart', draw: 'bars', points: [{ label: 'Mon', value: 1 }, { label: 'Tue', value: 4 }] }, 'r', 1);
    expect(a).toMatchObject({ type: 'chart', values: [1, 2, 3], labels: ['a', 'b', 'c'], draw: 'line' });
    expect(b).toMatchObject({ type: 'chart', values: [1, 4], labels: ['Mon', 'Tue'], draw: 'bars' });
  });

  it('still reads a level written the first way: `things` and `theme`', () => {
    const r = normalizeRoom({ theme: 'stone', things: [{ type: 'note', text: 'hi' }] }, { id: 'old' });
    expect(r.style.base).toBe('stone');
    expect(r.widgets.map((w) => w.type)).toEqual(['note']);
  });

  it('gives a room without a style the same style every time, and a kind its own', () => {
    expect(normalizeRoom({}, { id: 'french' }).style.key).toBe(normalizeRoom({}, { id: 'french' }).style.key);
    expect(normalizeRoom({ kind: 'gallery' }, { id: 'french' }).style.base).toBe('gallery');
    expect(normalizeRoom({ kind: 'gallery', style: 'stone' }, { id: 'french' }).style.base).toBe('stone');
  });

  it('builds a style from a preset and what a level changes, ignoring what it cannot read', () => {
    const s = resolveStyle({ base: 'study', wall: 'brick', wallColour: '#ABC', floor: 'lava', light: 'cool', accent: 'red' }, 'cabin');
    expect(s).toMatchObject({ base: 'study', wall: 'brick', wallColour: '#aabbcc', floor: 'boards', light: 'cool', accent: '#4f8a72' });
    expect(resolveStyle('nonsense', 'cabin').base).toBe('cabin');
    expect(resolveStyle({ base: 'study' }, 'cabin').key).toBe(resolveStyle('study', 'cabin').key);
  });

  it('says so when a room asks for a kind or decor the game does not have', () => {
    const warnings: string[] = [];
    const r = normalizeRoom({ name: 'Den', kind: 'dungeon', decor: ['plant', 'fountain', { type: 'rug', colour: '#7A2F35' }] }, { id: 'den' }, warnings);
    expect(r.kind).toBe('room');
    expect(r.decor).toEqual([{ type: 'plant', place: undefined, colour: undefined }, { type: 'rug', place: undefined, colour: '#7a2f35' }]);
    expect(warnings).toHaveLength(2);
  });
});

/** A stand-in Cabane: files by path, and a log of every operation asked of it. */
function standIn(files: Record<string, unknown>): Source & { asked: string[] } {
  const asked: string[] = [];
  return {
    kind: 'demo',
    workspace: { id: 'w', name: 'Stand-in' },
    asked,
    async batch(ops: OpCall[]): Promise<OpResult[]> {
      return ops.map(({ op, args = {} }): OpResult => {
        asked.push(op);
        const v = files[String(args.path)];
        if (op === 'files.read' && v !== undefined) return { ok: true, result: { content: typeof v === 'string' ? v : JSON.stringify(v), sha256: 'x', more: null } };
        if (op === 'asks.list') return { ok: true, result: { asks: [{ id: 'a' }, { id: 'b' }] } };
        return { ok: false, error: { kind: 'not_found', code: 'not_found', message: String(args.path) } };
      });
    },
    async mutate() {
      throw new Error('no writes');
    },
    async imageBlob() {
      throw new Error('no images');
    },
  };
}

describe('loadWorld on the demo workspace', () => {
  it('builds the rooms the level writes, in its order: from their own files and inline', async () => {
    const world = await loadWorld(demo());
    expect(world.name).toBe('Demo cabin');
    expect(world.rooms.map((r) => r.id)).toEqual(['reading', 'study', 'workshop', 'gallery', 'office', 'cellar']);
    expect(world.rooms.map((r) => r.name)).toEqual(['Reading room', 'Study', 'Workshop', 'Gallery', 'Office', 'Cellar']);
    expect(world.warnings.filter((w) => !w.includes('jukebox'))).toEqual([]);
  });

  it('puts in a room only what its file wrote, in order', async () => {
    const world = await loadWorld(demo());
    const types = (id: string) => world.rooms.find((r) => r.id === id)!.widgets.map((t) => t.type);
    expect(types('reading')).toEqual(['note', 'chalkboard', 'easel', 'painting']);
    expect(types('study')).toEqual(['flashcards', 'quiz', 'gauge', 'list', 'sign']);
    expect(world.rooms.find((r) => r.id === 'study')).toMatchObject({ kind: 'study', style: { base: 'study' } });
  });

  it('hangs one painting per image in a gallery folder', async () => {
    const gallery = (await loadWorld(demo())).rooms.find((r) => r.id === 'gallery')!;
    const paintings = gallery.widgets.filter((t) => t.type === 'painting');
    expect(paintings).toHaveLength(8);
    expect(paintings[0]).toMatchObject({ image: '/pictures/harbour-grid.svg', title: 'harbour grid' });
  });
  it('counts the documents in a folder', async () => {
    const office = (await loadWorld(demo())).rooms.find((r) => r.id === 'office')!;
    expect(office.widgets.find((w) => w.type === 'documents')).toMatchObject({ folder: '/papers', count: 3 });
    expect(office.style).toMatchObject({ base: 'parlour', wall: 'panels', floor: 'carpet', light: 'bright' });
  });

  it('says what it could not draw', async () => {
    const world = await loadWorld(demo());
    expect(world.warnings.some((w) => w.includes('jukebox'))).toBe(true);
  });

  it('hangs what the level says in the hall, counting the mail', async () => {
    const world = await loadWorld(demo());
    expect(world.hall).toMatchObject([{ type: 'board', id: 'hall/0-board' }, { type: 'mailbox', id: 'hall/mailbox', count: 1 }, { type: 'sign', look: 'banner' }]);
  });

  it('draws an empty hall when there is no level, and says so', async () => {
    const world = await loadWorld(demo(), { worldPath: '/nowhere/world.json' });
    expect(world.rooms).toEqual([]);
    expect(world.hall).toEqual([]);
    expect(world.levelFound).toBe(false);
    expect(world.warnings[0]).toContain('no level at /nowhere/world.json');
    expect(world.name).toBe('Demo cabin');
  });

  it('says in the cabin that there is no level, with the path tried and where to change it', async () => {
    const world = await loadWorld(demo(), { worldPath: '/nowhere/world.json' });
    expect(world.level).toEqual({ path: '/nowhere/world.json', state: 'missing' });
    const notice = levelNotice(world, true)!;
    expect(notice.title).toBe('No level here');
    expect(notice.lines[0]).toContain('/nowhere/world.json');
    expect(notice.lines[0]).toContain('no file there');
    expect(notice.lines[1]).toContain('Settings on the start screen');
    // The demo has no settings to point at.
    expect(levelNotice(world, false)!.lines[1]).not.toContain('Settings');
  });

  it('says in the cabin when the file holds no level', async () => {
    const notJson = await loadWorld(demo().withFiles('Demo cabin', { '/odd.json': 'not json' }), { worldPath: '/odd.json' });
    expect(notJson.level.state).toBe('notLevel');
    expect(levelNotice(notJson, true)!.lines[0]).toContain("/odd.json, but it isn't valid JSON");
    const list = await loadWorld(demo().withFiles('Demo cabin', { '/list.json': '[1, 2]' }), { worldPath: '/list.json' });
    expect(levelNotice(list, true)!.title).toBe('This file holds no level');
  });

  it('says nothing over a cabin whose level was read', async () => {
    const world = await loadWorld(demo());
    expect(world.level.state).toBe('found');
    expect(levelNotice(world, true)).toBeNull();
  });
});

describe('the level-only world', () => {
  const room = { name: 'Den', widgets: [{ type: 'note', text: 'hi' }] };

  it('reads the level and the files it names, and asks Cabane for no list of rooms or conversations', async () => {
    const source = standIn({
      '/game/world.json': { hall: [{ type: 'mailbox' }], rooms: [{ file: '/rooms/french/game.json' }, { id: 'inline', name: 'Inline', widgets: [] }] },
      '/rooms/french/game.json': { name: 'Français', kind: 'study', widgets: [{ type: 'gauge', value: 3 }] },
    });
    const world = await loadWorld(source);
    expect(world.rooms.map((r) => [r.id, r.name])).toEqual([['french', 'Français'], ['inline', 'Inline']]);
    expect(world.rooms[0]!.widgets.map((w) => w.id)).toEqual(['french/0-gauge']);
    expect(new Set(source.asked)).toEqual(new Set(['files.read', 'asks.list']));
    expect(world.sources).toEqual(['/game/world.json', '/rooms/french/game.json']);
  });

  it('reads a level longer than one page whole, by following `more`', async () => {
    const text = JSON.stringify({ hall: [], rooms: [{ id: 'den', name: 'Den', widgets: [{ type: 'note', text: 'hi' }] }] }, null, 2);
    const lines = text.split('\n');
    const cut = 5;
    const base = standIn({});
    const source: Source = {
      ...base,
      async batch(ops: OpCall[]): Promise<OpResult[]> {
        return ops.map(({ op, args = {} }): OpResult => {
          if (op !== 'files.read' || args.path !== '/game/world.json') return { ok: false, error: { kind: 'not_found', code: 'not_found', message: String(args.path) } };
          const from = Number(args.startLine ?? 1);
          const first = from === 1;
          return {
            ok: true,
            result: {
              content: (first ? lines.slice(0, cut) : lines.slice(cut)).join('\n') + (first ? '\n' : ''),
              sha256: 'x',
              more: first ? { op: 'files.read', args: { path: '/game/world.json', startLine: cut + 1 } } : null,
            },
          };
        });
      },
    };
    const world = await loadWorld(source);
    expect(world.level.state).toBe('found');
    expect(world.rooms.map((r) => r.id)).toEqual(['den']);
  });

  it('still loads a level with `cabaneRooms`, `cabaneRoom` and `standard`, and says each is no longer read', async () => {
    const source = standIn({
      '/game/world.json': { rooms: [{ cabaneRoom: 'french', kind: 'study' }, { cabaneRoom: 'empty', name: 'Empty', standard: false }, { cabaneRooms: '*' }] },
      '/rooms/french/game.json': { ...room, name: 'Français' },
    });
    const world = await loadWorld(source);
    // A named Cabane room is its room file, with the entry on top; with no file, the entry alone.
    expect(world.rooms.map((r) => [r.id, r.name, r.kind])).toEqual([['french', 'Français', 'study'], ['empty', 'Empty', 'room']]);
    expect(world.rooms[0]!.widgets.map((w) => w.type)).toEqual(['note']);
    expect(source.asked).not.toContain('rooms.list');
    expect(world.warnings.some((w) => w.includes('"cabaneRooms"'))).toBe(true);
    expect(world.warnings.filter((w) => w.includes('"cabaneRoom"'))).toHaveLength(2);
    expect(world.warnings.some((w) => w.includes('"standard"'))).toBe(true);
  });

  it('names a room file after its folder when the file is a game.json, and after itself otherwise', async () => {
    const source = standIn({ '/game/world.json': { rooms: ['/rooms/den/game.json', { file: '/levels/cellar.json' }, { file: '/levels/cellar.json', id: 'again' }] }, '/rooms/den/game.json': room, '/levels/cellar.json': room });
    expect((await loadWorld(source)).rooms.map((r) => r.id)).toEqual(['den', 'cellar', 'again']);
  });

  it('says when a file the level names is missing, and watches for it', async () => {
    const world = await loadWorld(standIn({ '/game/world.json': { rooms: [{ file: '/rooms/later/game.json' }] } }));
    expect(world.rooms).toEqual([]);
    expect(world.warnings[0]).toContain('/rooms/later/game.json');
    expect(world.sources).toContain('/rooms/later/game.json');
  });
});

describe('the widget library', () => {
  const folders = readdirSync('src/widgets', { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);

  it('finds every widget by its folder, which holds its fields, its look and its panel', () => {
    expect(folders.length).toBeGreaterThan(10);
    for (const f of folders) {
      expect(readdirSync(`src/widgets/${f}`).sort(), f).toEqual(expect.arrayContaining(['fields.ts', 'look.tsx', 'panel.tsx']));
      expect(defOf(f)?.type, f).toBe(f);
    }
    expect(allDefs().map((d) => d.type).sort()).toEqual([...folders].sort());
  });

  it('reads every example as the widget it is, and says what each field is', () => {
    for (const def of allDefs()) {
      const w = normalizeWidget(def.example, 'library', 0);
      expect(w.type, def.type).toBe(def.type);
      expect(Object.keys(def.fields).length, def.type).toBeGreaterThan(0);
      expect(def.about.length, def.type).toBeGreaterThan(20);
    }
  });

  it('reads an old name as the widget it became, and a retired one as a crate that says why', () => {
    expect(normalizeWidget({ type: 'page', path: '/rooms/a/index.html' }, 'r', 0)).toMatchObject({ type: 'easel', path: '/rooms/a/index.html', label: 'Easel' });
    expect(normalizeWidget({ type: 'picture', image: '/a.png' }, 'r', 0)).toMatchObject({ type: 'painting' });
    expect(normalizeWidget({ type: 'notebooks', conversations: { room: 'x' } }, 'r', 0)).toMatchObject({ type: 'unknown', originalType: 'notebooks', why: expect.stringContaining('answerphone') });
    expect(normalizeWidget({ type: 'chalkboard', chat: { room: 'x' } }, 'r', 0)).toMatchObject({ type: 'unknown', why: expect.stringContaining('conversation') });
    expect(normalizeWidget({ type: 'chalkboard', conversation: 'c1' }, 'r', 0)).toMatchObject({ type: 'chalkboard', conversation: 'c1' });
  });
});

describe('the widget library in the game', () => {
  it('has a room for every widget, holding its example, its name and its card, all placed', async () => {
    const source = demo().withFiles('Widget library', { '/game/world.json': showroomLevel() });
    const world = await loadWorld(source);
    expect(world.rooms).toHaveLength(allDefs().length);
    for (const def of allDefs()) {
      const room = world.rooms.find((r) => r.id === (def.type === 'unknown' ? 'crate' : def.type))!;
      expect(room, def.type).toBeDefined();
      // A gallery becomes paintings; everything else is itself.
      const example = room.widgets.find((w) => w.id.startsWith(`${room.id}/example`))!;
      expect(example.type, def.type).toBe(def.type === 'gallery' ? 'painting' : def.type);
      expect(room.widgets.map((w) => w.type)).toEqual(expect.arrayContaining(['sign', 'note']));
    }
    const layout = buildLayout(world);
    expect(layout.dropped).toEqual([]);
    expect(world.warnings.filter((w) => !w.includes('jukebox'))).toEqual([]);
  });
});

describe('attention', () => {
  it('is what the level says on any widget: true, or why', () => {
    expect(attentionOf(normalizeWidget({ type: 'note', text: 'a', attention: true }, 'r', 0))).toBe(true);
    expect(attentionOf(normalizeWidget({ type: 'gauge', value: 3, attention: 'Falling' }, 'r', 0))).toBe('Falling');
    expect(attentionOf(normalizeWidget({ type: 'gauge', value: 3, attention: false }, 'r', 0))).toBeNull();
    expect(attentionOf(normalizeWidget({ type: 'jukebox', attention: 'Even a crate' }, 'r', 0))).toBe('Even a crate');
  });

  it('is raised by a mailbox with mail and a board with an urgent or due pin, by themselves', async () => {
    const world = await loadWorld(standIn({ '/game/world.json': { hall: [{ type: 'mailbox' }, { type: 'board', pins: ['calm'] }, { type: 'board', pins: [{ text: 'Now', urgent: true }] }, { type: 'board', pins: [{ text: 'Soon', due: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10) }, { text: 'Done', urgent: true, kind: 'todo', done: true }] }] } }));
    expect(world.hall.map((w) => attentionOf(w))).toEqual(['2 waiting', null, 'Now', 'Soon']);
  });

  it('follows a gallery onto its first painting', async () => {
    const gallery = (await loadWorld(demo())).rooms.find((r) => r.id === 'gallery')!;
    const flagged = normalizeRoom({ widgets: [{ type: 'gallery', images: ['/a.png', '/b.png'], attention: 'New' }] }, { id: 'g' });
    expect(gallery.widgets.every((w) => attentionOf(w) === null)).toBe(true);
    const world = await loadWorld(standIn({ '/game/world.json': { rooms: [{ id: 'g', name: 'G', widgets: flagged.widgets.map(() => ({ type: 'gallery', images: ['/a.png', '/b.png'], attention: 'New' })) }] } }));
    expect(world.rooms[0]!.widgets.map((w) => attentionOf(w))).toEqual(['New', null]);
  });
});

describe('watching the level files', () => {
  it('names every file the world depends on', async () => {
    const world = await loadWorld(demo());
    expect(world.sources).toEqual(['/game/world.json', '/rooms/reading/game.json', '/rooms/study/game.json', '/rooms/workshop/game.json', '/game/gallery.json']);
  });

  it('changes its stamp when a level file is edited or appears, and not otherwise', async () => {
    const source = demo();
    const { sources } = await loadWorld(source);
    const before = await levelStamp(source, sources);
    expect(await levelStamp(source, sources)).toBe(before);
    await source.mutate('files.write', { path: '/rooms/reading/game.json', content: '{ "style": "parlour" }' });
    const appeared = await levelStamp(source, sources);
    expect(appeared).not.toBe(before);
    await source.mutate('files.write', { path: '/game/world.json', content: '{ "name": "Renamed" }' });
    expect(await levelStamp(source, sources)).not.toBe(appeared);
    expect((await loadWorld(source)).name).toBe('Renamed');
  });
});

describe('layout', () => {
  it('places every widget of the demo, each in its own room, none inside a wall', async () => {
    const world = await loadWorld(demo());
    const layout = buildLayout(world);
    expect(layout.dropped).toEqual([]);
    expect(layout.notes).toEqual([]);
    const total = world.rooms.reduce((n, r) => n + r.widgets.length, 0) + world.hall.length + (world.outside?.widgets.length ?? 0);
    expect(layout.placements).toHaveLength(total);
    for (const p of layout.placements) {
      // A wall widget sits just inside its room, so the cell it's in is that room's.
      const inward = 0.3;
      const x = p.x + Math.sin(p.rotY) * inward;
      const z = p.z + Math.cos(p.rotY) * inward;
      expect(zoneAt(layout, p.mount === 'wall' ? x : p.x, p.mount === 'wall' ? z : p.z)).toBe(p.zone);
      expect(specOf(p.widget.type).mount).toBe(p.mount);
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
    const over = buildLayout(worldOf([{ name: 'a', widgets: paintings(60) }]));
    expect(over.dropped).toHaveLength(60 - 39);
    expect(over.notes).toHaveLength(60 - 39);
  });

  it('hangs a widget on the wall it asks for, on either side of the hall', () => {
    const room = (name: string) => ({
      name,
      widgets: [
        { type: 'note', text: 'a', id: 'plain' },
        { type: 'note', text: 'b', id: 'left', place: 'left' },
        { type: 'note', text: 'c', id: 'right', place: 'right' },
        { type: 'note', text: 'd', id: 'front', place: 'front' },
        { type: 'note', text: 'e', id: 'back', place: 'back' },
      ],
    });
    const layout = buildLayout(worldOf([room('north'), room('south')]));
    expect(layout.plans.map((p) => p.side)).toEqual(['north', 'south']);
    expect(layout.notes).toEqual([]);
    for (const p of layout.placements.filter((pl) => pl.zone > 0)) {
      const asked = p.widget.place ?? 'back';
      expect(`${p.widget.id}: ${wallOf(layout, p)}`).toBe(`${p.widget.id}: ${asked}`);
    }
  });

  it('gives a board two faces side by side, growing the room until it has them', () => {
    const layout = buildLayout(worldOf([{ name: 'a', widgets: [{ type: 'note', text: 'first' }, { type: 'board', pins: ['x'], place: 'back' }, { type: 'board', pins: ['y'], size: 'small' }] }]));
    const [note, wide, small] = layout.placements.filter((p) => p.zone === 1);
    expect(wide).toMatchObject({ span: 2 });
    expect(small).toMatchObject({ span: 1 });
    expect(wallOf(layout, wide!)).toBe('back');
    // Midway between two faces: half a cell off the centre of either.
    const plan = layout.plans[0]!;
    expect(((wide!.x / CELL - plan.x0) * 2) % 2).toBeCloseTo(0);
    expect(layout.notes).toEqual([]);
    expect(note!.span).toBe(1);
  });

  it('makes a gallery long and shallow with benches, and a study with shelves and a rug', () => {
    const pictures = Array.from({ length: 9 }, (_, i) => ({ type: 'painting', image: `/p/${i}.png` }));
    const layout = buildLayout(worldOf([{ name: 'g', kind: 'gallery', widgets: pictures }, { name: 's', kind: 'study', widgets: [{ type: 'flashcards', cards: [{ front: 'a', back: 'b' }] }] }, { name: 'bare', kind: 'gallery', furnish: false, widgets: pictures }]));
    const [g, s, bare] = layout.plans;
    // Nine pictures on the two long walls: five on the back, four either side of the door.
    expect(g).toMatchObject({ d: 3, w: 5 });
    expect(layout.placements.filter((p) => p.zone === 1).map((p) => wallOf(layout, p)).sort()).toEqual([...Array(5).fill('back'), ...Array(4).fill('front')]);
    const of = (zone: number) => layout.props.filter((p) => p.zone === zone).map((p) => p.decor.type).sort();
    expect(of(1).every((t) => t === 'bench') && of(1).length > 0).toBe(true);
    expect(of(2)).toEqual(['bookshelf', 'bookshelf', 'rug']);
    expect(s!.w).toBeGreaterThanOrEqual(4);
    expect(of(bare!.zone)).toEqual([]);
    // Nothing the kind added stands where the player comes in.
    for (const plan of layout.plans) expect(blocked(layout, plan.entry.x, plan.entry.z)).toBe(false);
  });

  it('places decor without taking a widget’s place, and says when there was no room for it', () => {
    const layout = buildLayout(worldOf([{ name: 'a', decor: ['plant', 'plant', 'lamp', 'rug', 'window', 'bookshelf', 'bench'], widgets: [{ type: 'note', text: 'n' }, { type: 'quiz', questions: [{ prompt: 'p', options: ['a', 'b'], answer: 0 }] }] }]));
    expect(layout.props.map((p) => p.decor.type).sort()).toEqual(['bench', 'bookshelf', 'lamp', 'plant', 'plant', 'rug', 'window']);
    expect(layout.notes).toEqual([]);
    const spots = [...layout.placements, ...layout.props.filter((p) => p.decor.type !== 'rug')].map((p) => `${p.x.toFixed(2)},${p.z.toFixed(2)}`);
    expect(new Set(spots).size).toBe(spots.length);
    for (const p of layout.props) expect(zoneAt(layout, p.x + Math.sin(p.rotY) * 0.3, p.z + Math.cos(p.rotY) * 0.3)).toBe(1);
  });

  it('gives the hall a foyer long enough for what hangs in it, beside the spawn', () => {
    const hall = [{ type: 'board', pins: ['x'] }, { type: 'mailbox' }, { type: 'note', text: 'welcome' }];
    const layout = buildLayout(worldOf([{ name: 'a', widgets: [] }], hall));
    const placed = layout.placements.filter((p) => p.zone === 0);
    expect(placed).toHaveLength(3);
    expect(placed[0]).toMatchObject({ span: 2 });
    // Everything hangs on the hall's long walls, before the first door.
    const firstDoor = Math.min(...layout.plans.map((p) => p.door.cx));
    for (const p of placed) {
      expect(Math.abs(Math.cos(p.rotY))).toBeGreaterThan(0.9);
      expect(p.x / CELL).toBeLessThan(firstDoor);
    }
    expect(layout.notes).toEqual([]);
    // More to hang makes a longer foyer, never a dropped widget.
    const notes = Array.from({ length: 7 }, (_, i) => ({ type: 'note', text: String(i) }));
    const full = buildLayout(worldOf([{ name: 'a', widgets: [] }], [...hall, ...notes]));
    expect(full.dropped).toEqual([]);
    expect(full.cols).toBeGreaterThan(layout.cols);
    // A widget that stands on the floor has no place in the hall, and the level's author is told.
    const floor = buildLayout(worldOf([], [{ type: 'quiz', questions: [{ prompt: 'p', options: ['a', 'b'], answer: 0 }] }]));
    expect(floor.dropped).toHaveLength(1);
    expect(floor.notes[0]).toContain('only has walls');
  });

  it('keeps the player in their room when the level is redrawn around them', () => {
    const notes = (n: number) => Array.from({ length: n }, (_, i) => ({ type: 'note', text: String(i) }));
    const before = buildLayout(worldOf([{ name: 'a', widgets: notes(2) }, { name: 'b', widgets: notes(2) }]));
    const after = buildLayout(worldOf([{ name: 'a', widgets: notes(20) }, { name: 'b', widgets: notes(2) }, { name: 'c', widgets: [] }]));
    const b = before.plans[1]!;
    const kept = carryOver(before, after, { x: b.entry.x, z: b.entry.z, yaw: 1 })!;
    expect(zoneAt(after, kept.x, kept.z)).toBe(after.plans.findIndex((p) => p.room.id === b.room.id) + 1);
    // A room that's gone leaves nowhere to stand.
    const gone = buildLayout(worldOf([{ name: 'a', widgets: [] }]));
    expect(carryOver(before, gone, { x: b.entry.x, z: b.entry.z, yaw: 0 })).toBeNull();
    // In the hall, the player stays in the hall.
    const inHall = carryOver(before, after, { ...before.spawn })!;
    expect(zoneAt(after, inHall.x, inHall.z)).toBe(0);
  });

  it('stops the player at walls and furniture, and slides along them', async () => {
    const layout = buildLayout(await loadWorld(demo()));
    const { x, z } = layout.spawn;
    // Walking west from the spawn runs into the end of the hall.
    const west = slide(layout, x, z, -10, 0);
    expect(west.x).toBeGreaterThan(CELL);
    expect(west.x).toBeLessThanOrEqual(x);
    // Pushing diagonally into that wall still moves along it.
    const diagonal = slide(layout, west.x, west.z, -1, 0.5);
    expect(diagonal.z).toBeGreaterThan(west.z);
    const table = layout.obstacles[0]!;
    expect(blocked(layout, table.x, table.z)).toBe(true);
  });

  it('groups the things that sit on a table onto tables, in order and by place, growing the room for them', () => {
    const doc = (id: string, place?: string) => ({ type: 'documents', id, files: ['/a.md'], ...(place ? { place } : {}) });
    const layout = buildLayout(worldOf([{ name: 'a', widgets: [doc('a'), { type: 'note', text: 'n' }, doc('b'), doc('c'), doc('d'), doc('e', 'left'), doc('f', 'left')] }]));
    expect(layout.notes).toEqual([]);
    expect(layout.tables.map((t) => t.places)).toEqual([2, 3, 1]);
    const on = layout.placements.filter((p) => p.mount === 'table');
    expect(on.map((p) => p.widget.id.split('/')[1])).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    for (const p of on) {
      expect(p.y).toBe(TABLE.top);
      // Each thing is on the top of one table, within its length.
      const t = layout.tables.find((tb) => Math.hypot(tb.x - p.x, tb.z - p.z) <= TABLE.w / 2)!;
      expect(t).toBeDefined();
      expect(t.zone).toBe(p.zone);
    }
    // The two that asked for the left share a table on that side; each table blocks the floor it stands on.
    const left = layout.tables.find((t) => t.places === 2)!;
    const plan = layout.plans[0]!;
    expect(plan.side).toBe('north');
    expect(left.x).toBeLessThan((plan.x0 + plan.w / 2) * CELL);
    for (const t of layout.tables) expect(blocked(layout, t.x, t.z)).toBe(true);
    // More than a room holds makes it bigger, never a dropped thing; past the largest room, the map says so.
    const many = buildLayout(worldOf([{ name: 'a', widgets: Array.from({ length: 30 }, (_, i) => doc(String(i))) }]));
    expect(many.dropped).toEqual([]);
    expect(many.tables).toHaveLength(10);
    // The hall has no floor for a table.
    const hall = buildLayout(worldOf([], [doc('x')]));
    expect(hall.dropped).toHaveLength(1);
    expect(hall.notes[0]).toContain('only has walls');
  });

  it('draws an empty world as a hall with no rooms', () => {
    const layout = buildLayout(worldOf([]));
    expect(layout.plans).toEqual([]);
    expect(ascii(layout).split('\n')).toEqual(['#######', '#.....#', '#.....#', '#######']);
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
