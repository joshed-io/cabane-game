import { defineWidget, isObj, oneOf, str } from '../kit';

export const PIN_COLOURS = ['yellow', 'pink', 'green', 'blue', 'orange', 'white'] as const;
export type PinColour = (typeof PIN_COLOURS)[number];

/** One thing pinned to a board: a post-it, a todo, or a photo. */
export type Pin = {
  kind: 'note' | 'todo' | 'photo';
  /** The few words written large on it. */
  text: string;
  /** The rest, in Markdown, read in the panel. */
  detail?: string;
  colour: PinColour;
  done?: boolean;
  /** Not to be missed: it gets a red pin, and the board needs attention. */
  urgent?: boolean;
  /** A date (`2026-12-24`) it's due on. */
  due?: string;
  image?: string;
  /** Where it came from in the workspace, linked from the panel. */
  file?: string;
  conversation?: string;
};

export type BoardBody = { title?: string; pins: Pin[]; results?: string };

/** True when a pin's date is today, tomorrow or already past. */
export function dueSoon(pin: Pin, now = Date.now()): boolean {
  if (!pin.due || pin.done) return false;
  return new Date(pin.due).getTime() - now < 2 * 86_400_000;
}

/** A pin that can't be missed: marked urgent, or due within two days, and not done. */
export const hotPin = (pin: Pin, now = Date.now()): boolean => !pin.done && (pin.urgent === true || dueSoon(pin, now));

function pin(raw: unknown, index: number): Pin[] {
  if (typeof raw === 'string' && raw.trim()) return [{ kind: 'note', text: raw, colour: PIN_COLOURS[index % 4]! }];
  if (!isObj(raw)) return [];
  const image = str(raw.image);
  const kind = oneOf(['note', 'todo', 'photo'] as const, raw.kind) ?? (image && !str(raw.text) ? 'photo' : typeof raw.done === 'boolean' ? 'todo' : image ? 'photo' : 'note');
  const text = str(raw.text) ?? str(raw.title) ?? (kind === 'photo' ? '' : undefined);
  if (text === undefined || (kind === 'photo' && !image)) return [];
  const due = str(raw.due);
  return [
    {
      kind,
      text,
      detail: str(raw.detail),
      colour: oneOf(PIN_COLOURS, raw.colour ?? raw.color) ?? (kind === 'photo' ? 'white' : PIN_COLOURS[index % 4]!),
      done: kind === 'todo' ? raw.done === true : undefined,
      urgent: raw.urgent === true || undefined,
      due: due && !Number.isNaN(Date.parse(due)) ? due : undefined,
      image,
      file: str(raw.file),
      conversation: str(raw.conversation),
    },
  ];
}

export default defineWidget<BoardBody>({
  type: 'board',
  mount: 'wall',
  span: 2,
  sizes: true,
  label: 'Board',
  verb: 'Read',
  top: (span) => (span === 2 ? 0.75 : 0.6),
  about: 'A cork board of post-its, todos and photos. An urgent pin, or one due within two days, makes the board need attention by itself.',
  fields: {
    title: 'Written on a strip along the top.',
    pins: 'A bare string is a post-it. Or `{ kind, text, detail, colour, urgent, due, done, image, file, conversation }`: `kind` is `note`, `todo` or `photo`.',
    results: 'A CSV path: a todo ticked in the panel adds `done` or `not done`.',
    size: '`large` (default, 4 m, 10 pins on the wall) or `small` (6 pins).',
  },
  example: {
    type: 'board',
    title: "Don't miss",
    pins: [
      { kind: 'todo', text: 'Renew the passport', due: '2027-01-15', urgent: true, detail: 'The form is filled in. **Two photos** still to take.' },
      { text: 'Recital on Saturday', colour: 'pink' },
      { kind: 'photo', image: '/pictures/lake-at-dawn.svg', text: 'Last summer' },
      'A bare string is a post-it too',
    ],
  },
  read(o) {
    if (!Array.isArray(o.pins)) return null;
    return { title: str(o.title), pins: o.pins.flatMap((p, i) => pin(p, i)), results: str(o.results) };
  },
  attention(w) {
    const hot = w.pins.find((p) => hotPin(p));
    return hot ? hot.text || 'An urgent pin' : null;
  },
});
