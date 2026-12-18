import { nearest, spaces, wallBoxes } from '../../shared/space.mjs';
import { isoDay } from '../widgets/dates';
import { kinds, styles, type Shape } from '../../shared/kinds.mjs';
import type { Snapshot, Content, RoomRow, Thing, Entry } from './schema';
const examples: Record<Shape, Content> = {
  duration: {minutes: 12},
  words: { text: 'Take a moment. What can wait until tomorrow?' },
  list: {
    items: [
      { id: 'one', text: 'Sketch the ridge', detail: '2027-01-03' },
      { id: 'two', text: 'Pack a picnic', done: true, detail: '2027-01-04' },
    ],
  },
  number: { label: 'Trail', value: 7, max: 12, unit: 'km' },
  series: { label: 'Morning walks', points: [3, 6, 2, 8, 7].map((v, i) => ({ t: '2027-01-0' + (i + 1), v })) },
  pictures: {
    pictures: ['lake-at-dawn', 'pine-ridge', 'orchard'].map((name) => ({
      url: '/demo/images/' + name + '.svg',
      caption: name.replaceAll('-', ' '),
    })),
  },
  pages: { pages: [{ id: 'a', title: 'At dawn', text: 'A heron takes flight across the lake.' }] },
  feed: { lines: [{ id: 'a', at: '08:15', text: 'The first snow is on the ridge.' }] },
  question: {
    prompt: 'Which trail today?',
    options: [
      { id: 'a', text: 'The orchard' },
      { id: 'b', text: 'The ridge' },
    ],
    cards: [{ id: 'a', front: 'The lake', back: 'Le lac' }],
  },
};
function exhibit(shape: Shape, kind: string, full: boolean): Content {
  const count = full ? 12 : kind === 'checklist' ? 6 : 2;
  const rows = Array.from({ length: count }, (_, i) => {
    const date = new Date();
    date.setDate(date.getDate() + i * 3 + 1);
    return {
      id: String(i),
      text: ['Sketch the ridge', 'Pack a picnic', 'Find a trail', 'Check the map', 'Fill the bottles', 'Take a photo'][i % 6]!,
      detail: 'Follow the path by the lake, then turn left at the bridge.',
      date: isoDay(date),
      ...(kind === 'checklist' || (kind === 'board' && i === 1) ? { done: i === 1 || i === 4 } : {}),
    };
  });
  if (kind === 'card') {
    const recipe = `**20 minutes · serves two**

## Ingredients
- 120 g flour
- 1 tsp baking powder
- 1 egg
- 150 ml milk
- 1 tbsp melted butter
- Fresh berries and maple syrup

## Method
1. Mix the flour and baking powder.
2. Whisk the egg with the milk and butter.
3. Stir together and ladle into a warm pan.
4. Flip when bubbles appear. Serve with berries and syrup.`;
    return {
      text: full ? recipe.replaceAll('berries', 'walnuts').replaceAll('maple syrup', 'honey') + '\n\n' + rows.map(r => '## Variation ' + r.id + '\nTry a pinch of cinnamon and finish with sliced autumn fruit.').join('\n\n') : recipe,
      url: '/demo/images/' + (full ? 'walnuts' : 'berries') + '.jpg',
      link: 'https://commons.wikimedia.org/wiki/Category:Pancakes',
    };
  }
  if (kind === 'flashcards') return {prompt:'Recall the route', cards:rows.map(r=>({id:r.id, front:r.text, back:r.detail}))};
  if (shape === 'list') return { items: rows };
  const sample = examples[shape];
  if (!full) return sample;
  switch (shape) {
    case 'words':
      return { text: rows.map((r) => '- ' + r.text + ' · ' + r.detail).join('\n') };
    case 'series':
      return { label: 'Hike', points: rows.map((r, v) => ({ v, t: r.date, label: r.text })) };
    case 'pages':
      return { pages: rows.map((r) => ({ id: r.id, title: r.text, text: r.detail, date: r.date })) };
    case 'feed':
      return { lines: rows.map((r) => ({ id: r.id, at: r.date, text: r.detail })) };
    case 'pictures':
      return { pictures: rows.map((r, i) => ({ ...sample.pictures![i % 3], caption: r.text })) };
    case 'question':
      return {
        prompt: 'What comes next?',
        options: rows.map(({ id, text }) => ({ id, text })),
        cards: rows.map((r) => ({ id: r.id, front: r.text, back: r.detail })),
      };
    default:
      return sample;
  }
}
export function sampleWorld(id: string): Snapshot {
  const library = id === 'library',
    stress = id === 'stress';
  const names = Object.keys(kinds);
  const interactive = names.filter((k) => kinds[k]!.shape || ['clock', 'timer'].includes(k));
  const rooms: RoomRow[] = [],
    things: Thing[] = [];
  function room(id: string, name: string, kind = 'room') {
    rooms.push({ id, name, kind, order: rooms.length, style: styles[rooms.length % styles.length]!, width: 4, depth: 4, note: '' });
  }
  function add(room: string, kind: string, n: number) {
    const { shape, surfaces } = kinds[kind]!;
    const floor = surfaces[0] === 'floor';
    const surface = floor ? 'floor' : ['back', 'left', 'right'][Math.floor(n / 4)]!;
    // Leave room to see the entire bench from the showroom doorway.
    const showroom = library && kind === 'bench' && room !== 'yard';
    const x = showroom ? 4 : 1 + (n % 4) * 2,
      y = showroom ? 4.5 : floor ? 2 + Math.floor(n / 4) * 2 : 1.55;
    things.push({
      id: 'thing-' + things.length,
      title: kind[0].toUpperCase() + kind.slice(1),
      kind,
      content: shape ? examples[shape] : null,
      flag: stress ? n % 2 === 0 : kind === 'board',
      place: { room, surface, x, y, size: 1, turn: 0 },
    });
  }
  room('hall', 'Hall', 'hall');
  room('yard', 'Yard', 'yard');
  if (!stress) {
    add('hall', 'sign', 1);
    add('yard', 'tree', 0);
    add('yard', 'bench', 3);
  }
  const demo = [
    ['board', 'clock', 'diary', 'jar', 'bookshelf', 'note', 'lamp', 'plant'],
    ['painting', 'gallery', 'frame', 'photobook', 'poster', 'window'],
    ['chart', 'progress', 'quiz', 'timer', 'list', 'slate', 'journal', 'book'],
  ];
  for (let i = 0; i < (library ? names.length : stress ? 30 : demo.length); i++) {
    const r = 'room-' + i;
    room(r, library ? names[i]! : stress ? 'Room ' + (i + 1) : ['Study', 'Gallery', 'Workshop'][i]!);
    const group = library
      ? [names[i]!]
      : stress
        ? Array.from({ length: 10 }, (_, n) => interactive[(10 * i + n) % interactive.length]!)
        : demo[i]!;
    group.forEach((k, n) => add(r, k, library ? 1 : n));
  }
  // Keep the original numbered destinations. Flank each example with two extremes.
  if (library)
    for (const t of things.slice(3)) {
      if (!interactive.includes(t.kind)) continue;
      const shape = kinds[t.kind]!.shape;
      if (shape) t.content = exhibit(shape, t.kind, false);
      if (t.kind === 'card') t.title = 'Berry pancakes';
      if (t.kind === 'slate') t.title = 'What is on your mind today as you look back at the week and plan the one ahead?';
      t.place.x = 4;
      if (t.place.surface === 'floor') t.place.y = 4;
      for (const full of [false, true])
        things.push({
          ...t,
          id: t.kind + (full ? '-full' : '-empty'),
          place: { ...t.place, x: full ? 6.6 : 1.4 },
          title: full ? t.kind === 'card' ? 'Sunday morning pancakes with toasted walnuts and honey' : 'A few things to see on the way back home' : 'Empty ' + t.kind,
          content: full && shape ? exhibit(shape, t.kind, true) : null,
        });
    }
  return {
    id,
    name: library ? 'Kind library' : stress ? 'Stress cabin' : 'Lakeside',
    rooms,
    things,
    seq: 0,
    settings: { time: 'day', yard: true, last_place: null },
  };
}
export function sampleEdit(s: Snapshot, name: string, args: Partial<Thing> & { sound?: string; items?: Entry[]; lines?: Entry[] }) {
  if (name === 'update_room')
    return { ...s, rooms: s.rooms.map(r => r.id === args.id ? { ...r, sound: args.sound } : r) };
  if (name === 'create_thing')
    return {
      ...s,
      things: [...s.things, { id: 'local-' + s.seq, kind: args.kind!, title: '', flag: false, content: null, place: args.place! }],
      seq: s.seq + 1,
    };
  if (name === 'delete_thing') return { ...s, things: s.things.filter((t) => t.id !== args.id) };

  return {
    ...s,
    things: s.things.map((t) => {
      if (t.id !== args.id) return t;
      if (name === 'move_thing') return { ...t, place: args.place! };
      if (name === 'update_thing') {
        if (!args.place) return { ...t, kind: args.kind!, look:args.look };
        const room = spaces(s.rooms).get(t.place.room)!;
        const boxes = wallBoxes(room, s.things);
        for (const surface of kinds[args.kind!]!.surfaces) {
          const place = nearest(room, s.things, args.kind!, { ...args.place, surface, turn: 0 }, t.id, boxes);
          if (place) return { ...t, kind: args.kind!, place };
        }
        return t;
      }
      if (name === 'set_content') return { ...t, content: args.content! };
      const field = name === 'add_lines' ? 'lines' : kinds[t.kind]?.shape === 'pages' ? 'pages' : 'items';
      const rows = new Map(t.content?.[field]?.map((e) => [e.id, e]));
      for (const row of args.items ?? args.lines ?? []) rows.set(row.id, { ...rows.get(row.id), ...row });
      return { ...t, content: { [field]: [...rows.values()].slice(-100) } };
    }),
  };
}
