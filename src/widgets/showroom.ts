import type { Obj, WidgetDef } from './kit';
import { CRATE, allDefs } from './registry';

// The widget library: a level with a room for every widget, built from the
// widget folders themselves. Each room holds the widget's own example, a sign
// with its name, and a card with its fields and the example to copy. A widget
// added later gets its room here with nothing kept in step by hand.
//
// It runs on the demo workspace, which is what the examples point at.

const ORDER = { wall: 0, floor: 1, table: 2 } as const;
const WHERE = { wall: 'Hangs on a wall', floor: 'Stands on the floor', table: 'Sits on a table, which the game puts in the room' } as const;

/** The card beside a widget: what it is, its fields, and a sample to copy. */
export function card(def: WidgetDef<any>): string {
  const rows = Object.entries(def.fields).map(([k, v]) => `| \`${k}\` | ${v.replace(/\|/g, '\\|')} |`);
  const two = def.span === 2;
  const sizes = def.mount !== 'wall' ? '' : def.sizes ? (two ? ', two faces of wall, or one with `"size": "small"`' : ', one face of wall, or two with `"size": "large"`') : two ? ', two faces of wall' : ', one face of wall';
  return [
    def.about,
    `${WHERE[def.mount]}${sizes}. ${def.type === CRATE ? '' : `The prompt says **${def.verb}**.`}`,
    `| Field | |\n| --- | --- |\n${rows.join('\n')}`,
    'Any widget also takes `id`, `label`, `place`, `size` and `attention`.',
    `${def.aliases?.length ? `Older name${def.aliases.length > 1 ? 's' : ''} still read: ${def.aliases.map((a) => `\`${a}\``).join(', ')}.\n\n` : ''}What hangs in this room, to copy:`,
    `\`\`\`json\n${JSON.stringify(def.example, null, 2)}\n\`\`\``,
  ].join('\n\n');
}

export function showroomLevel(): Obj {
  const defs = allDefs().sort((a, b) => Number(a.type === CRATE) - Number(b.type === CRATE) || ORDER[a.mount] - ORDER[b.mount] || a.type.localeCompare(b.type));
  return {
    version: 2,
    name: 'Widget library',
    hall: {
      style: 'gallery',
      widgets: [
        { type: 'sign', id: 'library', look: 'banner', size: 'large', text: 'The widget library\nOne room per widget', detail: 'Every widget the game can draw has a room here: the widget itself, a sign with its name, and a card with its fields and a sample to copy.\n\nThe rooms are made from the widgets’ own folders, so a widget added to the game is here the same day. The map (**M**) lists them all.' },
      ],
    },
    rooms: defs.map((def) => {
      const example = def.example as Obj;
      return {
        id: def.type === CRATE ? 'crate' : def.type,
        name: def.type === CRATE ? 'crate' : def.type,
        style: 'gallery',
        furnish: false,
        widgets: [
          // The widget faces the door; its name and its card hang beside it, or behind it when it stands on the floor.
          { ...example, id: 'example', place: example.place ?? (def.mount === 'wall' ? 'back' : 'centre') },
          { type: 'sign', id: 'name', look: 'plaque', place: 'back', text: def.type === CRATE ? 'crate' : def.type, detail: def.about },
          { type: 'note', id: 'card', place: 'back', label: `${def.type === CRATE ? 'crate' : def.type}: fields and a sample`, title: def.type === CRATE ? 'A crate' : def.label, text: card(def) },
        ],
      };
    }),
  };
}
