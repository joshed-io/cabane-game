import { expect, test } from 'vitest';
import { project } from './schema';
import { sampleWorld, sampleEdit } from './samples';
import { buildLayout, poseAt } from './layout';
import { preview } from './build';

const layout = buildLayout(project(sampleWorld('demo')));
for (const zone of [0, 1, 2, 4]) {
  const f = layout.frames[zone]!;
  for (const surface of ['left', 'right', 'back', 'front', 'floor']) {
    test(f.room.name + ' ' + surface + ' maps aim to stored metres', () => {
      const floor = surface === 'floor';
      const hand = { kind: floor ? 'bench' : 'sign', size: 0.75, turn: floor ? 1 : 0 };
      const place = { room: f.room.id, surface, x: 2.33, y: floor ? 5.61 : 1.6, size: hand.size, turn: hand.turn };
      const pos = poseAt(f, place);
      const start = poseAt(f, { ...place, surface: 'floor', x: 4, y: 4 });
      const hit = preview(f, { ...start, y: 1.6 }, { x: pos.x - start.x, z: pos.z - start.z, y: floor ? -1.6 : 0 }, hand);
      expect(hit?.place).toEqual({ ...place, x: 2.3, y: floor ? 5.6 : 1.6 });
    });
  }
}
test('block overlap, wrong surface, bounds and player, ignoring the original when moving', () => {
  const f = layout.frames[1]!;
  const start = { ...poseAt(f, { room: f.room.id, surface: 'floor', x: 1, y: 5, size: 1, turn: 0 }), y: 1.6 };
  const aim = (kind: string, x = 0, y = 0, id?: string) => preview(f, start, { x, y, z: -3 }, { kind, id, size: 1, turn: 0 })?.reason;
  expect(aim('board')).toBeTruthy();
  expect(aim('board', 0, 0, 'thing-3')).toBe('');
  expect(aim('board', -0.9)).toBeTruthy();
  expect(aim('bench')).toBe('Aim at the floor');
  expect(aim('bench', 0, -20)).toBe('Step back');
});

for (const sample of ['demo', 'library']) {
  test(sample + ' preserves content across moves and kind changes without changing the source', () => {
    const s = sampleWorld(sample);
    const original = s.things.find((t) => t.kind === 'board')!;
    const place = { ...original.place, surface: 'front', x: 1.2, y: 1.5, size: 0.75 };
    const moved = sampleEdit(s, 'move_thing', { id: original.id, place });
    const swapped = sampleEdit(moved, 'update_thing', { id: original.id, kind: 'checklist' });
    expect(swapped.things.find((t) => t.id === original.id)).toEqual({ ...original, kind: 'checklist', place });
    expect(original.kind).toBe('board');
    const removed = sampleEdit(swapped, 'delete_thing', { id: original.id });
    expect(removed.things.some((t) => t.id === original.id)).toBe(false);
    const created = sampleEdit(removed, 'create_thing', { kind: 'list', place });
    expect(created.things.at(-1)).toMatchObject({ kind: 'list', place, content: null });
  });
}
