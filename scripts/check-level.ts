// Reads a level, or a room file, from disk and says what the game would make
// of it: each room's kind, size and style, where every widget landed, and the
// notes the map would show. It needs no Cabane and no token.
//
//   pnpm check-level <level.json> [--root <dir>]
//
// `--root` is a folder laid out like the workspace, for a level that points at
// other files (`{ "file": ... }`, a gallery's `folder`, a widget's `from`).
// Tasks aren't on disk: a board reads as empty and a task as open.
//
// It runs through Vite (scripts/check-level.mjs), which is what finds the
// widget folders, as it does in the game.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { OpCall, OpResult, Source } from '../src/source/types';
import { CELL, ascii, buildLayout, isYard, wallOf } from '../src/world/layout';
import { loadWorld } from '../src/world/load';
import { attentionOf, normalizeWidget } from '../src/world/schema';

export async function main(args: string[]): Promise<number> {
const rootAt = args.indexOf('--root');
const root = rootAt >= 0 ? args[rootAt + 1] : undefined;
const file = args.find((a, i) => !a.startsWith('--') && (rootAt < 0 || i !== rootAt + 1));
if (!file) {
  console.error('usage: pnpm check-level <level.json> [--root <dir>]');
  return 2;
}

let raw: unknown;
try {
  raw = JSON.parse(readFileSync(file, 'utf8'));
} catch (e) {
  console.error(`${file} is not valid JSON: ${(e as Error).message}`);
  return 1;
}
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
if (!isObj(raw)) {
  console.error(`${file} holds ${Array.isArray(raw) ? 'a list' : typeof raw}, not a level: a level is an object.`);
  return 1;
}
// A file with no `rooms` and no `hall` is one room: it's checked as the only room of a level.
const level = 'rooms' in raw || 'hall' in raw ? raw : { rooms: [{ id: 'room', name: 'This room', ...raw }] };
const LEVEL = '/level.json';

const notFound = (path: string): OpResult => ({ ok: false, error: { kind: 'not_found', code: 'not_found', message: `no file at ${path}` } });
const mime = (name: string) => (/\.(png|jpe?g|gif|webp|svg)$/i.test(name) ? `image/${name.split('.').pop()}` : /\.json$/i.test(name) ? 'application/json' : 'text/markdown');
const source: Source = {
  kind: 'demo',
  workspace: { id: 'local', name: typeof level.name === 'string' ? level.name : 'This level' },
  async batch(ops: OpCall[]): Promise<OpResult[]> {
    return ops.map(({ op, args: a = {} }): OpResult => {
      const path = String(a.path ?? '');
      if (op === 'files.read') {
        if (path === LEVEL) return { ok: true, result: { path, content: JSON.stringify(level), more: null } };
        const disk = root && join(root, path);
        return disk && existsSync(disk) && statSync(disk).isFile() ? { ok: true, result: { path, content: readFileSync(disk, 'utf8'), more: null } } : notFound(path);
      }
      if (op === 'files.list') {
        const disk = root && join(root, path);
        const names = disk && existsSync(disk) && statSync(disk).isDirectory() ? readdirSync(disk).filter((n) => statSync(join(disk, n)).isFile()) : [];
        const want = typeof a.mime === 'string' ? a.mime : '';
        return { ok: true, result: { path, folders: [], files: names.map((name) => ({ name, path: `${path}/${name}`, mime: mime(name), size: 0, updatedAt: '' })).filter((f) => f.mime.startsWith(want)) } };
      }
      if (op === 'asks.list') return { ok: true, result: { asks: [] } };
      // Tasks live in Cabane, not on disk: a board reads as empty and a task as open, so a level pointing at them checks without a note.
      if (op === 'tasks.list') return { ok: true, result: { tasks: [], total: 0, more: null } };
      if (op === 'tasks.read') return { ok: true, result: { task: { reference: String(a.reference ?? ''), title: String(a.reference ?? ''), state: 'open', version: 1 }, more: null } };
      return { ok: false, error: { kind: 'unknown_op', code: 'unknown_op', message: op } };
    });
  },
  async mutate() {
    throw new Error('check-level writes nothing');
  },
  async imageBlob() {
    throw new Error('check-level loads no images');
  },
};

const world = await loadWorld(source, { worldPath: LEVEL });
// As the game does: what the level hangs in the hall, then the welcome note.
const layout = buildLayout(world, [...world.hall, normalizeWidget({ type: 'note', id: 'welcome', label: 'Welcome', text: '-' }, 'hall', 99)]);

const m = (cells: number) => `${cells * CELL} m`;
console.log(`${world.name}: ${world.rooms.length} ${world.rooms.length === 1 ? 'room' : 'rooms'}\n`);
console.log(ascii(layout));
const describe = (zone: number) => {
  for (const p of layout.placements.filter((x) => x.zone === zone)) {
    const where = isYard(layout, zone) ? `${layout.yard!.placed[p.widget.id] ?? 'yard'}, ${p.mount === 'wall' ? (layout.yard!.stands.some((s) => s.key === p.widget.id) ? 'on a stand' : 'on the house') : p.mount === 'table' ? 'on a garden table' : 'on the grass'}` : p.mount === 'floor' ? 'floor' : p.mount === 'table' ? 'on a table' : zone === 0 ? 'wall' : `${wallOf(layout, p)} wall`;
    const wide = p.span === 2 ? ', two faces wide' : '';
    const crate = p.widget.type === 'unknown' ? `  <- a crate: the game can't read this "${String(p.widget.originalType)}"` : '';
    const flag = attentionOf(p.widget);
    const attention = flag ? `  (needs attention${flag === true ? '' : `: ${flag}`})` : '';
    console.log(`  ${(p.widget.type === 'unknown' ? 'crate' : p.widget.type).padEnd(11)} ${where}${wide}  "${p.widget.label}"${crate}${attention}`);
  }
  const decor = layout.props.filter((x) => x.zone === zone).map((x) => (x.key.includes('/auto-') ? `${x.decor.type} (comes with the kind)` : x.decor.type));
  if (decor.length) console.log(`  decor: ${decor.join(', ')}`);
};
console.log('\nHall (foyer)');
describe(0);
for (const plan of layout.plans) {
  const s = plan.room.style;
  console.log(`\n${plan.room.name}  [${plan.room.kind}, ${m(plan.w)} x ${m(plan.d)}, ${s.wall} walls, ${s.floor} floor, ${s.light} light]`);
  describe(plan.zone);
}
if (layout.yard) {
  const y = layout.yard;
  const o = y.style;
  console.log(`\nOutside  [${m(layout.cols)} x ${m(layout.rows)} with the house, ${o.ground}, ${o.path} path, ${o.fence === 'none' ? 'no' : o.fence} fence, ${o.house} house, ${o.roof} roof, sky: ${y.sky}]`);
  console.log('  The front door is at the west end of the hall; the path runs from the porch (_) to the gate (=).');
  describe(y.zone);
}
const notes = [...world.warnings.filter((w) => !w.startsWith('The level points at') || root), ...layout.notes];
const walls = layout.placements.filter((p) => p.mount === 'wall').length;
console.log(`\n${layout.placements.length} widgets placed (${walls} on walls), ${layout.props.length} pieces of decor, ${layout.dropped.length} left out.`);
if (notes.length) {
  console.log(`\n${notes.length} ${notes.length === 1 ? 'note' : 'notes'}:`);
  for (const n of notes) console.log(` - ${n}`);
  return 1;
}
console.log('No notes: the game reads all of it.');
return 0;
}

