import type { OpCall, OpResult } from '../source/types';

// The contract every widget folder fills in. A widget is one folder under
// src/widgets/, named after its type:
//
//   fields.ts    what the level writes for it, and how to read that (this file's `defineWidget`)
//   look.tsx     what it looks like in a room                  (src/game/parts.tsx has the pieces)
//   panel.tsx    what opens when it's used                    (src/ui/kit.tsx has the pieces)
//
// Nothing else names a widget. The registries find the folders by themselves,
// so adding a widget is adding a folder. docs/adding-a-widget.md is the long
// version of this comment.
//
// This file and every fields.ts run in Node too (the tests, check-level), so
// they import no React and nothing from src/game or src/ui.

export type Obj = Record<string, unknown>;

/** Where in a room something should go, as seen on walking in. The game picks the exact spot. */
export const PLACES = ['back', 'left', 'right', 'front', 'centre'] as const;
export type Place = (typeof PLACES)[number];

/** Hung on a wall, standing on the floor, or sitting on a table the game puts there for it. */
export type Mount = 'wall' | 'floor' | 'table';

/** What every widget has, whatever its type. */
export type WidgetBase = {
  type: string;
  /** Unique in the world: `<room id>/<n>-<type>` unless the level gives an `id`. */
  id: string;
  /** What the prompt and the panel's title say. */
  label: string;
  /** Where the level would like it. */
  place?: Place;
  /** `large` takes two wall faces where the type has a large form; `small` takes one. */
  size?: 'small' | 'large';
  /** The level says this needs looking at: `true`, or why. */
  attention?: true | string;
};

/** A widget as the game uses it: the common fields, and its type's own. */
export type Widget<B extends object = Obj> = WidgetBase & B;

export type HydrateContext = {
  warn: (message: string) => void;
  /** What the game remembers for this player, by key. Empty unless the widget's `hydrate` says `remembers`. */
  memory?: Record<string, unknown>;
};

export type WidgetDef<B extends object = Obj> = {
  /** The name a level writes in `type`. Also the folder's name. */
  type: string;
  /** Older names for the same thing, so a level written before a rename still loads. */
  aliases?: string[];
  mount: Mount;
  /** Wall faces (2 m each) it takes when the level sets no `size`. Default 1. */
  span?: 1 | 2;
  /** True when `size` changes it: `large` takes two faces, `small` one. */
  sizes?: boolean;
  /** How much floor it blocks, in metres from its centre. Floor widgets only. */
  radius?: number;
  /** How far above its origin its top is, in metres, for the attention marker. `span` is the faces it got. */
  top?: number | ((span: 1 | 2) => number);
  /** Its label when the level gives none. */
  label: string;
  /** What the prompt says you can do with it: "Read", "Open", "Look at". */
  verb: string;
  /** One or two sentences: what it is and what it's for. Shown in the widget library. */
  about: string;
  /** Each field a level can write, and what it does. Shown in the widget library. */
  fields: Record<string, string>;
  /** A working example, as a level would write it. The widget library hangs exactly this. */
  example: Obj;
  /**
   * Reads what the level wrote into the type's own fields. Returns null when
   * something it needs is missing (the widget becomes a crate), or `refuse(why)`
   * to say why. The common fields (`id`, `label`, `place`, `size`, `attention`)
   * are read by the game; `label` here is only a default. A different `type` in
   * the result hands the widget to that type, which is how an old form is read.
   */
  read: (o: Obj, refuse: (why: string) => null) => (B & { type?: string; label?: string }) | null;
  /**
   * When it needs attention by itself, why (a mailbox with mail, a board with an
   * urgent pin). `mine` is what it wrote to `results` in this visit, which the
   * world doesn't hold until it loads again: a widget whose attention follows
   * its results counts them, so the marker goes out as soon as it's done.
   */
  attention?: (w: Widget<B>, mine?: ResultRow[]) => string | null;
  /** Reads what it points at in the workspace when the world loads (a folder's images, the mail). */
  hydrate?: {
    calls: (w: Widget<B>) => OpCall[];
    /** What it becomes: itself with something counted, or several widgets (a gallery becomes its paintings). */
    apply: (w: Widget<B>, results: OpResult[], ctx: HydrateContext) => Widget[];
    /** Files whose change changes what it shows: the running game watches them, and reads the world again within seconds. */
    watch?: (w: Widget<B>) => string[];
    /** True when `apply` uses `ctx.memory`: the loader then asks the game's server for it. */
    remembers?: boolean;
  };
};

export const defineWidget = <B extends object>(def: WidgetDef<B>): WidgetDef<B> => def;

// ---- reading what a level wrote: never throws, and turns anything odd into undefined ----

export const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
export const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() !== '' ? v : undefined);
/** A number, or a string that is one (`"12.5"`, as a table's cell is). */
export const num = (v: unknown): number | undefined =>
  typeof v === 'number' ? (Number.isFinite(v) ? v : undefined) : typeof v === 'string' && /^\s*-?(\d+\.?\d*|\.\d+)\s*$/.test(v) ? Number(v) : undefined;
/** A `#rrggbb` colour, lower-cased. */
export const hex = (v: unknown): string | undefined => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toLowerCase() : undefined);
export const oneOf = <T extends string>(list: readonly T[], v: unknown): T | undefined => ((list as readonly string[]).includes(String(v)) ? (v as T) : undefined);
/** `center` and `middle` are read as `centre`. */
export const place = (v: unknown): Place | undefined => oneOf(PLACES, v === 'center' || v === 'middle' ? 'centre' : v);

/** The result of a call, or null when it failed. */
export const unwrap = <T>(r: OpResult | undefined): T | null => (r && r.ok ? (r.result as T) : null);

export type FileRow = { name: string; path: string; mime: string; size: number; updatedAt: string };

// ---- results: the CSV a widget appends to, and reading it back ----
//
// A widget that keeps what was done appends lines to the CSV its level names in
// `results` (src/ui/kit.tsx has `useResults` for that). A widget that shows what
// was done, such as a checklist's ticks, reads the same file back: in `hydrate`
// with `resultsCall` and `resultsOf`, and in its panel with `useResults(widget,
// { readBack: true })`, which also counts what was written in this visit.

export const RESULTS_HEADER = 'date,widget,item,result';

/** One line of a results file. `date` is an ISO time, `widget` the widget's id. */
export type ResultRow = { date: string; widget: string; item: string; result: string };

/** One CSV field: quoted when it holds a quote, a comma or a line break. */
export const csvField = (v: string): string => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** A row as the line written to the file. */
export const resultLine = (row: ResultRow): string => [row.date, row.widget, row.item, row.result].map(csvField).join(',');

/** CSV text as records of fields (RFC 4180: quoted fields may hold commas, `""` and line breaks). */
export function parseCsv(text: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let quoted = false;
  let started = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') (field += '"'), i++;
      else if (c === '"') quoted = false;
      else field += c;
      continue;
    }
    if (c === '"' && field === '') (quoted = true), (started = true);
    else if (c === ',') record.push(field), (field = ''), (started = true);
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      if (started || field !== '') record.push(field), records.push(record);
      record = [];
      field = '';
      started = false;
    } else (field += c), (started = true);
  }
  if (started || field !== '') record.push(field), records.push(record);
  return records;
}

/** The rows of a results file, oldest first, without its header. Lines that aren't four fields are skipped. */
export function parseResults(text: string | null | undefined): ResultRow[] {
  if (!text) return [];
  return parseCsv(text).flatMap((f) => {
    if (f.length < 4 || (f[0] === 'date' && f[1] === 'widget')) return [];
    return [{ date: f[0]!, widget: f[1]!, item: f[2]!, result: f.slice(3).join(',') }];
  });
}

/** The read a widget's `hydrate` asks for to get its results file. The loader follows a long file to its end. */
export const resultsCall = (path: string): OpCall => ({ op: 'files.read', args: { path, maxBytes: 23 * 1024 } });

/** The rows a widget wrote, from what `resultsCall` read. A file that isn't there yet holds none. */
export const resultsOf = (r: OpResult | undefined, widgetId: string): ResultRow[] =>
  parseResults(unwrap<{ content: string | null }>(r)?.content).filter((row) => row.widget === widgetId);

const sameRow = (a: ResultRow, b: ResultRow) => a.date === b.date && a.item === b.item && a.result === b.result;

/** What was read from the file, with what this visit wrote that it doesn't hold yet, oldest first. */
export const mergeRows = (read: ResultRow[], mine: ResultRow[]): ResultRow[] =>
  [...read, ...mine.filter((m) => !read.some((r) => sameRow(r, m)))].sort((a, b) => a.date.localeCompare(b.date));

/** The day an ISO time falls on, on this device's calendar: `2026-12-10`. */
export const dayOf = (iso: string | number | Date): string => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
