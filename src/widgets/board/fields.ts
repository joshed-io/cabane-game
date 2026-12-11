import { readFrom, ticksCalls, ticksOf, watchOf, type From } from '../from';
import { defineWidget, isObj, oneOf, str, type ResultRow } from '../kit';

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
  /**
   * The real thing a todo stands for: a task, or one `- [ ]` line of a file.
   * Whether it's done is read from there, and a tick is written there.
   */
  from?: From;
  /** Why `from` found nothing. Set when the world loads. */
  problem?: string;
};

export type BoardBody = { title?: string; pins: Pin[]; results?: string };

export const DONE = 'done';
export const NOT_DONE = 'not done';

/** What names a pin in what this visit did: the thing it points at, else its words. */
export const pinKey = (pin: Pin): string => (pin.from?.kind === 'task' ? `task:${pin.from.task}` : pin.from?.kind === 'file' ? `file:${pin.from.file}#${pin.from.item ?? pin.text}` : pin.text);

/** The line of its file a pin stands for. */
export const pinItem = (pin: Pin): string => (pin.from?.kind === 'file' ? (pin.from.item ?? pin.text) : pin.text);

/** Whether a pin is done now: as the level or its source says, then as this visit's ticks say. */
export function pinDone(pin: Pin, mine: ResultRow[] = []): boolean {
  const key = pinKey(pin);
  let done = pin.done === true;
  for (const r of mine) if (r.item === key) done = r.result === DONE;
  return done;
}

/** The pins with this visit's ticks counted. */
export const pinsNow = (pins: Pin[], mine: ResultRow[] = []): Pin[] => (mine.length ? pins.map((p) => (p.kind === 'todo' && pinDone(p, mine) !== (p.done === true) ? { ...p, done: !p.done } : p)) : pins);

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
  // A pin can point at one thing: a task, or a line of a file. A list of things is a checklist's.
  const asked = readFrom(raw.from);
  const from = asked?.kind === 'task' || asked?.kind === 'file' ? asked : undefined;
  const kind = oneOf(['note', 'todo', 'photo'] as const, raw.kind) ?? (from ? 'todo' : image && !str(raw.text) ? 'photo' : typeof raw.done === 'boolean' ? 'todo' : image ? 'photo' : 'note');
  const text = str(raw.text) ?? str(raw.title) ?? (from?.kind === 'file' ? from.item : from?.kind === 'task' ? from.task : undefined) ?? (kind === 'photo' ? '' : undefined);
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
      ...(from && kind === 'todo' ? { from } : {}),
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
  about:
    'A cork board of post-its, todos and photos. The words are the level’s; a todo can point at the real thing with `from`, a task or a line of a file, and then its tick is read from there and written there. An urgent pin, or one due within two days, makes the board need attention by itself.',
  fields: {
    title: 'Written on a strip along the top.',
    pins: 'A bare string is a post-it. Or `{ kind, text, detail, colour, urgent, due, image, file, conversation, from }`: `kind` is `note`, `todo` or `photo`. A todo’s `from` is `{ "task": "AD91" }` (ticked when the task is closed; a tick closes it, after asking) or `{ "file": "/todo.md", "item": "Renew the passport" }` (that `- [ ]` line; a tick is written in the file). Without `from`, a todo takes `done` from the level.',
    results: 'A CSV path: a todo without `from`, ticked in the panel, adds `done` or `not done`.',
    size: '`large` (default, 4 m, 10 pins on the wall) or `small` (6 pins).',
  },
  example: {
    type: 'board',
    title: "Don't miss",
    pins: [
      { kind: 'todo', text: 'Renew the passport', due: '2027-01-15', urgent: true, detail: 'The form is filled in. **Two photos** still to take.' },
      { kind: 'todo', text: 'Oil the shed door', from: { file: '/lists/shed-jobs.md', item: 'Oil the door hinges' }, colour: 'green' },
      { text: 'Recital on Saturday', colour: 'pink' },
      { kind: 'photo', image: '/pictures/lake-at-dawn.svg', text: 'Last summer' },
      'A bare string is a post-it too',
    ],
  },
  read(o) {
    if (!Array.isArray(o.pins)) return null;
    return { title: str(o.title), pins: o.pins.flatMap((p, i) => pin(p, i)), results: str(o.results) };
  },
  attention(w, mine) {
    const hot = pinsNow(w.pins, mine).find((p) => hotPin(p));
    return hot ? hot.text || 'An urgent pin' : null;
  },
  hydrate: {
    // Each pin that points at something reads it: one small read a pin.
    calls: (w) => w.pins.flatMap((p) => (p.from ? ticksCalls(p.from).slice(0, 1) : [])),
    apply(w, results, ctx) {
      let n = 0;
      const pins = w.pins.map((p): Pin => {
        if (!p.from) return p;
        const { items, problem } = ticksOf(p.from.kind === 'file' ? { ...p.from, item: pinItem(p) } : p.from, [results[n++]]);
        if (!items[0]) {
          ctx.warn(`A pin on "${w.label}" (“${p.text}”): ${problem ?? 'what it points at was not found.'}`);
          return { ...p, done: false, problem: problem ?? 'What this pin points at was not found.' };
        }
        return { ...p, done: items[0].done };
      });
      return [{ ...w, pins }];
    },
    watch: (w) => [...new Set(w.pins.flatMap((p) => watchOf(p.from)))],
  },
});
