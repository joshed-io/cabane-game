import type { Obj } from './kit';
import { CRATE, allDefs } from './registry';

// The stress cabin: a level made up to be big, so the game's cost per frame can
// be measured where it matters, on a cabin that has grown. It holds `rooms`
// rooms and `widgets` widgets of every type in turn, each one its type's own
// example, with decor in every room and a yard. Nothing about it is chosen at
// random, so two runs measure the same cabin.
//
// It runs on the demo workspace, as the widget library does, which is what the
// examples point at. `?stress` walks it; scripts/draw-calls.mjs measures it.

export const STRESS = { rooms: 30, widgets: 300 } as const;

const STYLES = ['cabin', 'study', 'gallery', 'stone', 'workshop', 'parlour'] as const;
const LIGHTS = ['warm', 'cool', 'bright', 'dim'] as const;
const PLACES = ['back', 'left', 'right', 'front', 'centre'] as const;
const DECOR: Array<Array<string | Obj>> = [
  ['window', 'plant', 'lamp', { type: 'rug' }],
  ['bookshelf', 'bench', 'plant'],
  ['lamp', 'window', 'bookshelf'],
  ['plant', 'plant', 'rug', 'bench'],
];

export function stressLevel(rooms: number = STRESS.rooms, widgets: number = STRESS.widgets): Obj {
  const defs = allDefs().filter((d) => d.type !== CRATE);
  const per = Math.max(1, Math.round(widgets / Math.max(1, rooms)));
  let n = 0;
  const next = (room: string): Obj => {
    const def = defs[n % defs.length]!;
    const example = def.example as Obj;
    n++;
    return { ...example, id: `${room}/w${n}`, place: example.place ?? PLACES[n % PLACES.length] };
  };
  const roomList = Array.from({ length: rooms }, (_, i) => {
    const id = `room-${i + 1}`;
    const count = i === rooms - 1 ? Math.max(0, widgets - n) : Math.min(per, Math.max(0, widgets - n));
    return {
      id,
      name: `Room ${i + 1}`,
      style: { base: STYLES[i % STYLES.length], light: LIGHTS[i % LIGHTS.length] },
      decor: DECOR[i % DECOR.length],
      widgets: Array.from({ length: count }, () => next(id)),
    };
  });
  return {
    version: 2,
    name: `Stress cabin: ${rooms} rooms, ${widgets} widgets`,
    hall: {
      widgets: [
        { type: 'sign', id: 'stress', look: 'banner', size: 'large', text: `Stress cabin\n${rooms} rooms, ${widgets} widgets`, detail: 'A cabin made up to be big, for measuring what a frame costs. Every widget is its type’s own example.' },
        { type: 'clock', id: 'hall-clock' },
        { type: 'note', id: 'hall-note', title: 'Hall', text: 'The hall of the stress cabin.' },
      ],
    },
    rooms: roomList,
    outside: {
      style: { ground: 'grass', path: 'gravel', fence: 'picket', roof: 'shingles' },
      sky: 'clock',
      widgets: [
        { type: 'sign', id: 'gate-sign', look: 'plaque', text: 'Stress cabin', place: 'gate' },
        { type: 'note', id: 'porch-note', title: 'Porch', place: 'porch', text: 'The yard of the stress cabin.' },
        { type: 'list', id: 'yard-list', title: 'Jobs', place: 'path', items: ['One', 'Two', 'Three'] },
      ],
      decor: ['tree', 'tree', 'hedge', 'flowers', 'rock', 'tree', 'lamppost', 'lamppost'],
    },
  };
}
