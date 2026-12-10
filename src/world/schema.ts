// The world format: what a workspace writes, and what the game draws.
//
// Nothing here names a room, a workspace or a subject. A world is a list of
// rooms, a room is a list of widgets, and a widget has a `type` the game knows how
// to draw and how to open. A type the game doesn't know still gets a place in the
// room (a crate), so the data and the game can change independently.
//
// docs/world-format.md is the written version of this file.

export const WORLD_VERSION = 1;

export const THEMES = ['cabin', 'study', 'gallery', 'stone', 'workshop', 'parlour'] as const;
export type ThemeName = (typeof THEMES)[number];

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
  | UnknownWidget;

export type Widget = WidgetBody & {
  /** Unique in the world: `<room id>/<n>-<type>` unless the file gives an `id`. */
  id: string;
  /** What the prompt and the panel's title say. */
  label: string;
};

export type WidgetType = Widget['type'];

export type Room = {
  id: string;
  name: string;
  theme: ThemeName;
  /** The Cabane room this game room came from, when it came from one. */
  cabaneRoom?: string;
  /** When something last happened in the room. Set by the loader, never by a file. */
  activeAt?: string;
  widgets: Widget[];
};

export type World = {
  version: number;
  name: string;
  rooms: Room[];
  /** What hangs in the hall, which belongs to no room. */
  hall: Widget[];
  /** Widgets the loader couldn't use, said once in the console and on the map. */
  warnings: string[];
};

/** Where a widget goes: hung on a wall, or standing on the floor. */
export const MOUNT: Record<WidgetType, 'wall' | 'floor'> = {
  note: 'wall',
  chalkboard: 'wall',
  notebooks: 'floor',
  gallery: 'wall',
  painting: 'wall',
  gauge: 'wall',
  list: 'wall',
  flashcards: 'floor',
  quiz: 'floor',
  page: 'floor',
  mailbox: 'wall',
  unknown: 'floor',
};

const DEFAULT_LABEL: Record<WidgetType, string> = {
  note: 'Note',
  chalkboard: 'Chalkboard',
  notebooks: 'Notebooks',
  gallery: 'Gallery',
  painting: 'Painting',
  gauge: 'Gauge',
  list: 'List',
  flashcards: 'Flashcards',
  quiz: 'Quiz',
  page: 'Page',
  mailbox: 'Mailbox',
  unknown: 'Crate',
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() !== '' ? v : undefined);
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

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

/** A stable theme for a room that doesn't name one, so rooms don't all look alike. */
export function themeFor(id: string): ThemeName {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return THEMES[(h >>> 0) % THEMES.length]!;
}

function binding(v: unknown): RoomBinding | undefined {
  if (typeof v === 'string' && v) return { room: v };
  if (isObj(v) && str(v.room)) return { room: str(v.room)!, limit: num(v.limit) };
  return undefined;
}

/**
 * One widget from a file, as the game uses it. Never throws: a widget the game
 * can't read becomes `unknown` and keeps its raw content, so it still has a place.
 */
export function normalizeWidget(raw: unknown, roomId: string, index: number): Widget {
  const o = isObj(raw) ? raw : {};
  const type = str(o.type) ?? 'unknown';
  const id = `${roomId}/${str(o.id) ?? `${index}-${slugify(type)}`}`;
  const label = (fallback: string) => str(o.label) ?? str(o.title) ?? fallback;
  const unknown = (): Widget => ({
    type: 'unknown',
    originalType: type,
    raw,
    id,
    label: str(o.label) ?? str(o.title) ?? (type === 'unknown' ? 'Crate' : `Crate (${type})`),
  });

  switch (type) {
    case 'note':
    case 'sign': {
      const text = str(o.text);
      const file = str(o.file);
      if (!text && !file) return unknown();
      return { type: 'note', id, label: label(DEFAULT_LABEL.note), title: str(o.title), text, file };
    }
    case 'chalkboard': {
      const chat = binding(o.chat);
      const conversation = str(o.conversation);
      if (!chat && !conversation) return unknown();
      return { type: 'chalkboard', id, label: label(DEFAULT_LABEL.chalkboard), chat, conversation };
    }
    case 'notebooks': {
      const conversations = binding(o.conversations);
      if (!conversations) return unknown();
      return { type: 'notebooks', id, label: label(DEFAULT_LABEL.notebooks), conversations };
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
      return { type: 'gallery', id, label: label(DEFAULT_LABEL.gallery), folder, images, limit: num(o.limit) };
    }
    case 'painting': {
      const image = str(o.image);
      if (!image) return unknown();
      return { type: 'painting', id, label: label(DEFAULT_LABEL.painting), image, title: str(o.title), caption: str(o.caption) };
    }
    case 'gauge': {
      const value = num(o.value);
      if (value === undefined) return unknown();
      return { type: 'gauge', id, label: label(DEFAULT_LABEL.gauge), value, max: num(o.max), unit: str(o.unit), detail: str(o.detail) };
    }
    case 'list': {
      if (!Array.isArray(o.items)) return unknown();
      const items = o.items.flatMap((it): ListWidget['items'] => {
        if (typeof it === 'string') return [it];
        if (isObj(it) && str(it.text)) return [{ text: str(it.text)!, detail: str(it.detail), done: it.done === true }];
        return [];
      });
      return { type: 'list', id, label: label(DEFAULT_LABEL.list), title: str(o.title), items };
    }
    case 'flashcards': {
      if (!Array.isArray(o.cards)) return unknown();
      const cards = o.cards.flatMap((c): Flashcard[] =>
        isObj(c) && str(c.front) && str(c.back)
          ? [{ front: str(c.front)!, back: str(c.back)!, image: str(c.image), hint: str(c.hint) }]
          : [],
      );
      if (!cards.length) return unknown();
      return { type: 'flashcards', id, label: label(DEFAULT_LABEL.flashcards), title: str(o.title), cards, results: str(o.results) };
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
      return { type: 'quiz', id, label: label(DEFAULT_LABEL.quiz), title: str(o.title), questions, results: str(o.results) };
    }
    case 'page': {
      const path = str(o.path);
      if (!path) return unknown();
      return { type: 'page', id, label: label(DEFAULT_LABEL.page), title: str(o.title), path };
    }
    case 'mailbox':
      return { type: 'mailbox', id, label: label(DEFAULT_LABEL.mailbox), target: str(o.target) };
    default:
      return unknown();
  }
}

/** One room from a file. `fallback` supplies what the file leaves out. */
export function normalizeRoom(raw: unknown, fallback: { id: string; name?: string; cabaneRoom?: string }): Room {
  const o = isObj(raw) ? raw : {};
  const id = slugify(str(o.id) ?? fallback.id);
  const theme = (THEMES as readonly string[]).includes(String(o.theme)) ? (o.theme as ThemeName) : themeFor(id);
  const widgets = Array.isArray(o.widgets) ? o.widgets.map((t, i) => normalizeWidget(t, id, i)) : [];
  return {
    id,
    name: str(o.name) ?? fallback.name ?? id,
    theme,
    cabaneRoom: str(o.cabaneRoom) ?? fallback.cabaneRoom,
    widgets,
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
