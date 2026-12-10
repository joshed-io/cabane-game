// The level format: what a workspace writes, and what the game draws.
//
// Nothing here names a room, a workspace or a subject. A world is a list of
// rooms. A room has a kind (its shape and where things go), a style (how it
// looks), widgets (what can be used) and decor (what is only there to be seen).
// A widget has a `type` the game knows how to draw and how to open. A type the
// game doesn't know still gets a place in the room (a crate), so the data and
// the game can change independently.
//
// docs/world-format.md is the written version of this file.

import { resolveStyle, styleNameFor, type Style, type StyleName } from './style';

export const WORLD_VERSION = 2;

/** A room's kind: its shape, where its widgets go, and what furniture comes with it. */
export const KINDS = ['room', 'gallery', 'study'] as const;
export type KindName = (typeof KINDS)[number];

/** The look a kind starts from when the level names no style. `room` has none: it gets one from its id. */
export const KIND_STYLE: Partial<Record<KindName, StyleName>> = { gallery: 'gallery', study: 'study' };

/** Where in a room something should go, as seen on walking in. The game picks the exact spot. */
export const PLACES = ['back', 'left', 'right', 'front', 'centre'] as const;
export type Place = (typeof PLACES)[number];

/** A widget that points at live Cabane data: the game reads it when it's needed. */
export type RoomBinding = { room: string; limit?: number };

export type NoteWidget = { type: 'note'; title?: string; text?: string; file?: string };
export type ChalkboardWidget = { type: 'chalkboard'; chat?: RoomBinding; conversation?: string };
export type NotebooksWidget = {
  type: 'notebooks';
  conversations: RoomBinding;
  /** How many notebooks to put on the table. Set by the loader, never by a file. */
  count?: number;
};
export type GalleryWidget = {
  type: 'gallery';
  folder?: string;
  images?: Array<{ image: string; title?: string; caption?: string }>;
  limit?: number;
};
export type PaintingWidget = { type: 'painting'; image: string; title?: string; caption?: string };
export type GaugeWidget = {
  type: 'gauge';
  value: number;
  max?: number;
  unit?: string;
  detail?: string;
};
export type ListWidget = {
  type: 'list';
  title?: string;
  items: Array<string | { text: string; detail?: string; done?: boolean }>;
};
export type Flashcard = { front: string; back: string; image?: string; hint?: string };
export type FlashcardsWidget = { type: 'flashcards'; title?: string; cards: Flashcard[]; results?: string };
export type QuizQuestion = {
  prompt: string;
  image?: string;
  options: string[];
  answer: number;
  explain?: string;
};
export type QuizWidget = { type: 'quiz'; title?: string; questions: QuizQuestion[]; results?: string };
export type PageWidget = { type: 'page'; title?: string; path: string };
export type MailboxWidget = {
  type: 'mailbox';
  /** Whose mail: a person's `@handle`. Without it, every open exchange in the workspace. */
  target?: string;
  /** How many exchanges are waiting. Set by the loader, never by a file. */
  count?: number;
};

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
  /** Not to be missed: it gets a red pin, in the room and in the panel. */
  urgent?: boolean;
  /** A date (`2026-12-24`) it's due on. */
  due?: string;
  image?: string;
  /** Where it came from in the workspace, linked from the panel. */
  file?: string;
  conversation?: string;
};
export type BoardWidget = { type: 'board'; title?: string; pins: Pin[]; results?: string };

export type DocumentsWidget = {
  type: 'documents';
  title?: string;
  /** Every text file in this folder, newest first. */
  folder?: string;
  files?: Array<{ file: string; title?: string }>;
  limit?: number;
  /** How many documents there are. Set by the loader, never by a file. */
  count?: number;
};

export type ChartWidget = {
  type: 'chart';
  title?: string;
  values: number[];
  /** One per value, when given. */
  labels?: string[];
  unit?: string;
  draw: 'line' | 'bars';
  /** A level to reach, drawn as a dashed line. */
  goal?: number;
  detail?: string;
};

/** How a sign is made. */
export const SIGN_LOOKS = ['plaque', 'banner', 'chalk', 'neon'] as const;
export type SignLook = (typeof SIGN_LOOKS)[number];
/** Words on a wall, read from across the room. */
export type SignWidget = {
  type: 'sign';
  /** What it says. A line break in the text is a line break on the sign. */
  text: string;
  look: SignLook;
  /** A `#rrggbb`: a plaque's board, a banner's cloth, a chalk sign's slate, a neon's light. */
  colour?: string;
  /** More, in Markdown, read in the panel. */
  detail?: string;
};

export type UnknownWidget = { type: 'unknown'; originalType: string; raw: unknown };

export type WidgetBody =
  | NoteWidget
  | ChalkboardWidget
  | NotebooksWidget
  | GalleryWidget
  | PaintingWidget
  | GaugeWidget
  | ListWidget
  | FlashcardsWidget
  | QuizWidget
  | PageWidget
  | MailboxWidget
  | BoardWidget
  | DocumentsWidget
  | ChartWidget
  | SignWidget
  | UnknownWidget;

export type Widget = WidgetBody & {
  /** Unique in the world: `<room id>/<n>-<type>` unless the file gives an `id`. */
  id: string;
  /** What the prompt and the panel's title say. */
  label: string;
  /** Where the level would like it. */
  place?: Place;
  /** `large` takes two wall faces where the type has a large form; `small` takes one. */
  size?: 'small' | 'large';
};

export type WidgetType = Widget['type'];

/**
 * The widget library: what the game needs to know about a type before it can
 * place it. What a type looks like is in src/game/widgets.tsx, and what it
 * opens is in src/ui/panels.tsx.
 */
export type WidgetSpec = {
  /** Hung on a wall, or standing on the floor. */
  mount: 'wall' | 'floor';
  /** Wall faces (2 m each) it takes when the level doesn't set a `size`. */
  span: 1 | 2;
  /** True when `size` changes it: `large` takes two faces, `small` one. */
  sizes?: boolean;
  /** How much floor it blocks, in metres from its centre. */
  radius?: number;
  /** Its label when the level gives none. */
  label: string;
  /** What the prompt says you can do with it. */
  verb: string;
};

export const WIDGETS: Record<WidgetType, WidgetSpec> = {
  note: { mount: 'wall', span: 1, label: 'Note', verb: 'Read' },
  chalkboard: { mount: 'wall', span: 1, label: 'Chalkboard', verb: 'Read' },
  notebooks: { mount: 'floor', span: 1, radius: 0.8, label: 'Notebooks', verb: 'Open' },
  gallery: { mount: 'wall', span: 1, label: 'Gallery', verb: 'Open' },
  painting: { mount: 'wall', span: 1, sizes: true, label: 'Painting', verb: 'Look at' },
  gauge: { mount: 'wall', span: 1, label: 'Gauge', verb: 'Check' },
  list: { mount: 'wall', span: 1, label: 'List', verb: 'Read' },
  flashcards: { mount: 'floor', span: 1, radius: 0.5, label: 'Flashcards', verb: 'Practise' },
  quiz: { mount: 'floor', span: 1, radius: 0.5, label: 'Quiz', verb: 'Take' },
  page: { mount: 'floor', span: 1, radius: 0.45, label: 'Page', verb: 'Look at' },
  mailbox: { mount: 'wall', span: 1, label: 'Mailbox', verb: 'Check' },
  board: { mount: 'wall', span: 2, sizes: true, label: 'Board', verb: 'Read' },
  documents: { mount: 'floor', span: 1, radius: 0.75, label: 'Documents', verb: 'Go through' },
  chart: { mount: 'wall', span: 1, sizes: true, label: 'Chart', verb: 'Read' },
  sign: { mount: 'wall', span: 1, sizes: true, label: 'Sign', verb: 'Read' },
  unknown: { mount: 'floor', span: 1, radius: 0.5, label: 'Crate', verb: 'Open' },
};

/** How many wall faces a widget asks for. */
export function spanOf(w: Widget): 1 | 2 {
  const spec = WIDGETS[w.type];
  if (spec.mount !== 'wall') return 1;
  if (spec.sizes && w.size) return w.size === 'large' ? 2 : 1;
  return spec.span;
}

/** Decor: things a room has for the look of it. Nothing opens when you walk up to one. */
export const DECOR = ['plant', 'rug', 'bench', 'bookshelf', 'window', 'lamp'] as const;
export type DecorType = (typeof DECOR)[number];
export type Decor = {
  type: DecorType;
  place?: Place;
  /** A `#rrggbb` for the part of it that has a colour: a rug's wool, a plant's pot. */
  colour?: string;
};

/** Where each kind of decor goes. */
export const DECOR_MOUNT: Record<DecorType, 'wall' | 'floor' | 'corner' | 'flat'> = {
  plant: 'corner',
  lamp: 'corner',
  rug: 'flat',
  bench: 'floor',
  bookshelf: 'wall',
  window: 'wall',
};

export type Room = {
  id: string;
  name: string;
  kind: KindName;
  style: Style;
  /** False when the level asked for the kind's own furniture to be left out. */
  furnish: boolean;
  /** The Cabane room this game room came from, when it came from one. */
  cabaneRoom?: string;
  /** When something last happened in the room. Set by the loader, never by a file. */
  activeAt?: string;
  widgets: Widget[];
  decor: Decor[];
};

export type World = {
  version: number;
  name: string;
  rooms: Room[];
  /** What hangs in the hall, which belongs to no room. */
  hall: Widget[];
  hallStyle: Style;
  /** The level files this world was read from, whether or not each exists yet: what a running game watches. */
  sources: string[];
  /** What the loader couldn't use, said once in the console and on the map. */
  warnings: string[];
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() !== '' ? v : undefined);
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const hex = (v: unknown): string | undefined => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toLowerCase() : undefined);
const oneOf = <T extends string>(list: readonly T[], v: unknown): T | undefined => ((list as readonly string[]).includes(String(v)) ? (v as T) : undefined);
/** `center` is read as `centre`. */
const place = (v: unknown): Place | undefined => oneOf(PLACES, v === 'center' || v === 'middle' ? 'centre' : v);

export function slugify(s: string): string {
  return (
    s
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'room'
  );
}

function binding(v: unknown): RoomBinding | undefined {
  if (typeof v === 'string' && v) return { room: v };
  if (isObj(v) && str(v.room)) return { room: str(v.room)!, limit: num(v.limit) };
  return undefined;
}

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

/**
 * One widget from a file, as the game uses it. Never throws: a widget the game
 * can't read becomes `unknown` and keeps its raw content, so it still has a place.
 */
export function normalizeWidget(raw: unknown, roomId: string, index: number): Widget {
  const o = isObj(raw) ? raw : {};
  const type = str(o.type) ?? 'unknown';
  const id = `${roomId}/${str(o.id) ?? `${index}-${slugify(type)}`}`;
  const label = (t: WidgetType) => str(o.label) ?? str(o.title) ?? WIDGETS[t].label;
  const common = { id, place: place(o.place), size: oneOf(['small', 'large'] as const, o.size) };
  const unknown = (): Widget => ({
    type: 'unknown',
    originalType: type,
    raw,
    ...common,
    label: str(o.label) ?? str(o.title) ?? (type === 'unknown' ? 'Crate' : `Crate (${type})`),
  });

  switch (type) {
    case 'sign': {
      const text = str(o.text);
      if (text) {
        const short = text.replace(/\s+/g, ' ').trim();
        const name = str(o.label) ?? str(o.title) ?? (short.length > 32 ? `${short.slice(0, 30)}…` : short);
        return { type: 'sign', ...common, label: name, text, look: oneOf(SIGN_LOOKS, o.look) ?? 'plaque', colour: hex(o.colour ?? o.color), detail: str(o.detail) };
      }
      // The first version of the format read `sign` as another word for `note`: one that points at a file still is.
      const file = str(o.file);
      if (!file) return unknown();
      return { type: 'note', ...common, label: label('note'), title: str(o.title), file };
    }
    case 'note': {
      const text = str(o.text);
      const file = str(o.file);
      if (!text && !file) return unknown();
      return { type: 'note', ...common, label: label('note'), title: str(o.title), text, file };
    }
    case 'chalkboard': {
      const chat = binding(o.chat);
      const conversation = str(o.conversation);
      if (!chat && !conversation) return unknown();
      return { type: 'chalkboard', ...common, label: label('chalkboard'), chat, conversation };
    }
    case 'notebooks': {
      const conversations = binding(o.conversations);
      if (!conversations) return unknown();
      return { type: 'notebooks', ...common, label: label('notebooks'), conversations };
    }
    case 'gallery': {
      const folder = str(o.folder);
      const images = Array.isArray(o.images)
        ? o.images.flatMap((im) => {
            if (typeof im === 'string') return [{ image: im }];
            if (isObj(im) && str(im.image)) return [{ image: str(im.image)!, title: str(im.title), caption: str(im.caption) }];
            return [];
          })
        : undefined;
      if (!folder && !images?.length) return unknown();
      return { type: 'gallery', ...common, label: label('gallery'), folder, images, limit: num(o.limit) };
    }
    case 'painting':
    case 'picture':
    case 'photo': {
      const image = str(o.image);
      if (!image) return unknown();
      return { type: 'painting', ...common, label: label('painting'), image, title: str(o.title), caption: str(o.caption) };
    }
    case 'gauge': {
      const value = num(o.value);
      if (value === undefined) return unknown();
      return { type: 'gauge', ...common, label: label('gauge'), value, max: num(o.max), unit: str(o.unit), detail: str(o.detail) };
    }
    case 'list': {
      if (!Array.isArray(o.items)) return unknown();
      const items = o.items.flatMap((it): ListWidget['items'] => {
        if (typeof it === 'string') return [it];
        if (isObj(it) && str(it.text)) return [{ text: str(it.text)!, detail: str(it.detail), done: it.done === true }];
        return [];
      });
      return { type: 'list', ...common, label: label('list'), title: str(o.title), items };
    }
    case 'flashcards': {
      if (!Array.isArray(o.cards)) return unknown();
      const cards = o.cards.flatMap((c): Flashcard[] =>
        isObj(c) && str(c.front) && str(c.back)
          ? [{ front: str(c.front)!, back: str(c.back)!, image: str(c.image), hint: str(c.hint) }]
          : [],
      );
      if (!cards.length) return unknown();
      return { type: 'flashcards', ...common, label: label('flashcards'), title: str(o.title), cards, results: str(o.results) };
    }
    case 'quiz': {
      if (!Array.isArray(o.questions)) return unknown();
      const questions = o.questions.flatMap((q): QuizQuestion[] => {
        if (!isObj(q) || !str(q.prompt) || !Array.isArray(q.options)) return [];
        const options = q.options.filter((x): x is string => typeof x === 'string');
        const answer = num(q.answer);
        if (options.length < 2 || answer === undefined || answer < 0 || answer >= options.length) return [];
        return [{ prompt: str(q.prompt)!, image: str(q.image), options, answer, explain: str(q.explain) }];
      });
      if (!questions.length) return unknown();
      return { type: 'quiz', ...common, label: label('quiz'), title: str(o.title), questions, results: str(o.results) };
    }
    case 'page': {
      const path = str(o.path);
      if (!path) return unknown();
      return { type: 'page', ...common, label: label('page'), title: str(o.title), path };
    }
    case 'mailbox':
      return { type: 'mailbox', ...common, label: label('mailbox'), target: str(o.target) };
    case 'board': {
      if (!Array.isArray(o.pins)) return unknown();
      const pins = o.pins.flatMap((p, i) => pin(p, i));
      return { type: 'board', ...common, label: label('board'), title: str(o.title), pins, results: str(o.results) };
    }
    case 'documents': {
      const folder = str(o.folder);
      const files = Array.isArray(o.files)
        ? o.files.flatMap((f) => {
            if (typeof f === 'string' && f) return [{ file: f }];
            if (isObj(f) && str(f.file)) return [{ file: str(f.file)!, title: str(f.title) }];
            return [];
          })
        : undefined;
      if (!folder && !files?.length) return unknown();
      return { type: 'documents', ...common, label: label('documents'), title: str(o.title), folder, files, limit: num(o.limit) };
    }
    case 'chart': {
      // Either `values` (with optional `labels`), or `points`: [{ label, value }].
      const points = Array.isArray(o.points) ? o.points.flatMap((p) => (isObj(p) && num(p.value) !== undefined ? [{ label: str(p.label) ?? '', value: num(p.value)! }] : [])) : [];
      const values = points.length ? points.map((p) => p.value) : Array.isArray(o.values) ? o.values.filter((v): v is number => num(v) !== undefined) : [];
      if (values.length < 2) return unknown();
      const given = points.length ? points.map((p) => p.label) : Array.isArray(o.labels) ? o.labels.map((l) => (typeof l === 'string' || typeof l === 'number' ? String(l) : '')) : [];
      const labels = given.length === values.length && given.some(Boolean) ? given : undefined;
      return { type: 'chart', ...common, label: label('chart'), title: str(o.title), values, labels, unit: str(o.unit), draw: o.draw === 'bars' ? 'bars' : 'line', goal: num(o.goal), detail: str(o.detail) };
    }
    default:
      return unknown();
  }
}

/** One piece of decor from a file: `"plant"`, or `{ "type": "rug", "colour": "#7a2f2f" }`. Anything else is left out. */
export function normalizeDecor(raw: unknown): Decor | null {
  const o = typeof raw === 'string' ? { type: raw } : isObj(raw) ? raw : {};
  const type = oneOf(DECOR, o.type);
  if (!type) return null;
  return { type, place: place(o.place), colour: hex(o.colour ?? o.color) };
}

/** The widgets a room or a hall lists. `things` is the name the first version of the format used. */
export const widgetList = (o: Obj): unknown[] => (Array.isArray(o.widgets) ? o.widgets : Array.isArray(o.things) ? o.things : []);

/** One room from a file. `fallback` supplies what the file leaves out. */
export function normalizeRoom(raw: unknown, fallback: { id: string; name?: string; cabaneRoom?: string }, warnings?: string[]): Room {
  const o = isObj(raw) ? raw : {};
  const id = slugify(str(o.id) ?? fallback.id);
  const name = str(o.name) ?? fallback.name ?? id;
  const kind = oneOf(KINDS, o.kind) ?? 'room';
  if (o.kind !== undefined && kind !== o.kind) warnings?.push(`"${name}" asks for the kind "${String(o.kind)}", which the game doesn't have: it's a plain room.`);
  // `theme` is the name the first version of the format used for `style`.
  const style = resolveStyle(o.style ?? o.theme, KIND_STYLE[kind] ?? styleNameFor(id));
  const decor: Decor[] = [];
  for (const d of Array.isArray(o.decor) ? o.decor : []) {
    const made = normalizeDecor(d);
    if (made) decor.push(made);
    else warnings?.push(`"${name}" lists decor the game doesn't have (${String(JSON.stringify(d)).slice(0, 60)}), so it was left out.`);
  }
  return {
    id,
    name,
    kind,
    style,
    furnish: o.furnish !== false,
    cabaneRoom: str(o.cabaneRoom) ?? fallback.cabaneRoom,
    widgets: widgetList(o).map((t, i) => normalizeWidget(t, id, i)),
    decor,
  };
}

/** Two rooms can't share an id, and two widgets can't either: later ones get a suffix. */
export function dedupe(rooms: Room[]): Room[] {
  const seenRooms = new Map<string, number>();
  const seenWidgets = new Set<string>();
  return rooms.map((room) => {
    const n = (seenRooms.get(room.id) ?? 0) + 1;
    seenRooms.set(room.id, n);
    const id = n === 1 ? room.id : `${room.id}-${n}`;
    const widgets = room.widgets.map((t) => {
      let tid = n === 1 ? t.id : t.id.replace(`${room.id}/`, `${id}/`);
      while (seenWidgets.has(tid)) tid += '+';
      seenWidgets.add(tid);
      return { ...t, id: tid };
    });
    return { ...room, id, widgets };
  });
}
