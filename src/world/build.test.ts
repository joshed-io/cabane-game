import { expect, test } from 'vitest';
import { project } from './schema';
import { sampleWorld, sampleEdit } from './samples';
import { buildLayout, poseAt } from './layout';
import { preview, aimPlace } from './build';

const layout = buildLayout(project(sampleWorld('demo')));
for (const zone of [0, 1, 2, 4]) {
  const f = layout.frames[zone]!;
  for (const surface of ['left', 'right', zone === 0 ? 'end' : 'back', 'front', 'floor']) {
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

test('the threshold sees into either zone but the jamb is not a mounting plane', () => {
  const door = layout.plans[0]!.door;
  const from = { x: 2 * door.cx + 1, z: 2 * door.cz + 1, y: 1.6 };
  const hand = { kind: 'note', size: 1, turn: 0 };
  const aim = (x: number, z: number) => aimPlace(layout, from, {x, y:0, z}, hand);
  expect(aim(0,-1)?.place.room).toBe('room-0');
  expect(aim(0,1)?.place.room).toBe('hall');
  expect(aim(1,0)).toBeNull();
});

test('passage pieces keep their metres and end follows the longer hall', () => {
  const s = sampleWorld('demo');
  const hall = layout.frames[0]!;
  const place = { room:'hall', surface:'left', x:10, y:1.6, turn:0, size:1 };
  const left = poseAt(hall,place);
  const right = poseAt(hall,{ ...place, surface:'right', x:-2 });
  const end = poseAt(hall,{ ...place, surface:'end', x:4 });
  expect(left.x).toBeCloseTo(right.x);
  const hit = preview(hall,{ x:left.x, y:1.6, z:left.z+2 },{ x:0, y:0, z:1 },{ kind:'note', size:1, turn:0 });
  expect(hit?.place.x).toBe(-2);
  s.rooms.push({ ...s.rooms.at(-1)!, id:'new', width:10 });
  const next = buildLayout(project(s)).frames[0]!;
  expect(poseAt(next, place).x).toBeCloseTo(left.x);
  expect(poseAt(next, { ...place, surface:'right', x:-2 }).x).toBeCloseTo(right.x);
  expect(poseAt(next,{ ...place, surface:'end', x:4 }).x).toBeGreaterThan(end.x);
  expect(poseAt(next,{ ...place, surface:'back', x:4 }).x).toBeCloseTo(next.x0+7.97);
});

test('signs grow around their centre, yielding to a neighbour, wall edge or door', () => {
  const s = sampleWorld('library');
  const sign = s.things.find(t => t.kind === 'sign' && t.place.room !== 'hall')!;
  s.things = [sign];
  sign.place.x = 3;
  const face = () => buildLayout(project(s)).placements[0]!.footprint;
  expect(face()).toEqual([1.4, 1]);
  sign.content = { text: 'Long paragraph. '.repeat(30) };
  expect(face()).toEqual([3.2, 2.1]);
  s.things.push({ ...sign, kind: 'clock', id: 'clock', content: null, place: { ...sign.place, x: 4.5 } });
  expect(face()).toEqual([2, 1.2]);
  sign.place.x = 0.8;
  expect(face()).toEqual([1.4, 1]);
  sign.place.surface = 'front';
  sign.place.x = 1;
  expect(face()).toEqual([2, 1.2]);
  sign.place.size = 0.5;
  expect(face()).toEqual([3.2, 2.1]);
});

test('clipboard grows with tasks, but a clock keeps its space', () => {
  const s = sampleWorld('library');
  const clip = s.things.find(t=>t.id==='checklist-full')!;
  s.things=[clip];
  clip.place.x=4;
  const face=()=>buildLayout(project(s)).placements[0]!.footprint;
  expect(face()).toEqual([2.1,2.1]);
  clip.content!.items!.splice(6);
  expect(face()).toEqual([1.9,1.85]);
  s.things.push({...clip,kind:'clock',id:'clock',content:null,place:{...clip.place,x:5.1}});
  expect(face()).toEqual([1.5,1.3]);
});
