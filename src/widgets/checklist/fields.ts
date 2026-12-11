import { fromLabel, readFrom, ticksCalls, ticksOf, watchOf, type From } from '../from';
import { dayOf, defineWidget, isObj, oneOf, resultsCall, resultsOf, str, type ResultRow } from '../kit';

export type CheckItem = {
  id: string;
  text: string;
  detail?: string;
  /** Ticked where it lives. Set from `from` when the world loads, never by a level. */
  done?: boolean;
  /** A workspace file that goes with it: a task's description. */
  file?: string;
};

export type ChecklistBody = {
  title?: string;
  /** What the level wrote, or what `from` holds: then the level writes none. */
  items: CheckItem[];
  /** Where the items live: a Markdown file's `- [ ]` lines, or a board's open tasks. A tick is written there. */
  from?: From;
  /** Why `from` gave nothing, for the panel and the level's author. Set when the world loads. */
  problem?: string;
  /** The CSV each tick and untick is added to. Without `from`, the ticks are read back from it. */
  results?: string;
  /** `daily`: only today's ticks count, for a routine. */
  resets?: 'daily';
  detail?: string;
  /** What this checklist wrote to `results` before. Set when the world loads, never by a level. */
  rows?: ResultRow[];
};

export const TICKED = 'ticked';
export const UNTICKED = 'unticked';

/**
 * The items ticked now. With `from`, an item is ticked where it lives, and
 * `rows` are what this visit did since. Without it, the rows are the record:
 * each item's last line wins, and with `resets: "daily"` only today's count.
 */
export function tickedIds(w: Pick<ChecklistBody, 'items' | 'resets' | 'from'>, rows: ResultRow[], now: number | Date = Date.now()): Set<string> {
  const today = dayOf(now);
  const ids = new Set(w.items.map((i) => i.id));
  const ticked = new Set<string>(w.from ? w.items.filter((i) => i.done).map((i) => i.id) : []);
  for (const row of [...rows].sort((a, b) => a.date.localeCompare(b.date))) {
    if (!ids.has(row.item) || (!w.from && w.resets === 'daily' && dayOf(row.date) !== today)) continue;
    if (row.result === TICKED) ticked.add(row.item);
    else if (row.result === UNTICKED) ticked.delete(row.item);
  }
  return ticked;
}

function items(raw: unknown[]): CheckItem[] {
  const seen = new Set<string>();
  return raw.flatMap((it): CheckItem[] => {
    const text = typeof it === 'string' ? str(it) : isObj(it) ? str(it.text) : undefined;
    if (!text) return [];
    // An item's id is what its lines name, so a level can reword it without losing its ticks. Without one, the text is the id.
    const id = (isObj(it) && (str(it.id) ?? (typeof it.id === 'number' ? String(it.id) : undefined))) || text;
    if (seen.has(id)) return [];
    seen.add(id);
    return [{ id, text, detail: isObj(it) ? str(it.detail) : undefined }];
  });
}

export default defineWidget<ChecklistBody>({
  type: 'checklist',
  mount: 'wall',
  label: 'Checklist',
  verb: 'Tick',
  top: 0.62,
  about:
    'A clipboard of things to tick. Pointed at a Markdown file with `from`, its items are that file’s `- [ ]` lines and a tick changes the line to `- [x]` in the file itself; pointed at a board, each open task is an item and a tick closes it, after asking. Or the level writes the `items` and each tick is a line in `results`, read back from it: with `resets: "daily"` that starts clear each day, for a routine.',
  fields: {
    title: 'Written at the top of the sheet.',
    from: 'Where the items live. `{ "file": "/lists/shed.md" }`: every `- [ ]` line of that Markdown file, or with `"section": "Roof"` those under that heading; a tick is written into the file. `{ "tasks": { "board": "AD", "tag": "this-week" } }`: each open task on that board; a tick closes the task. With `from`, the level writes no `items`.',
    items: 'Without `from`: `[{ id, text, detail }]`, or bare strings. `id` is what the lines name, so the text can change without losing its ticks; without one, the text is the id. `detail` is Markdown, in the panel.',
    results: 'A CSV path. A line per tick or untick: `item` is the id, `result` is `ticked` or `unticked`. Without `from`, the ticks are read back from it, and without either they last until the page closes. With `from`, it is a history beside the file.',
    resets: '`daily`, without `from`: only today’s ticks count (the player’s own calendar). Otherwise a tick stays until it’s unticked.',
    detail: 'Markdown, above the items in the panel.',
  },
  example: {
    type: 'checklist',
    title: 'The shed',
    from: { file: '/lists/shed-jobs.md' },
  },
  read(o, refuse) {
    if (o.from !== undefined) {
      const from = readFrom(o.from);
      if (!from) return refuse('A checklist’s `from` is `{ "file": "/a/list.md" }` or `{ "tasks": { "board": "AD" } }`.');
      if (from.kind === 'csv' || from.kind === 'folder') return refuse(`A checklist ticks the \`- [ ]\` lines of a Markdown file, or a board’s tasks; ${fromLabel(from)} is neither.`);
      return { title: str(o.title), items: [], from, results: str(o.results), detail: str(o.detail) };
    }
    if (!Array.isArray(o.items)) return null;
    const list = items(o.items);
    if (!list.length) return refuse('A checklist needs `items`: strings, or `{ id, text }`.');
    return { title: str(o.title), items: list, results: str(o.results), resets: oneOf(['daily'] as const, o.resets), detail: str(o.detail) };
  },
  hydrate: {
    calls: (w) => (w.from ? ticksCalls(w.from) : w.results ? [resultsCall(w.results)] : []),
    apply(w, results, ctx) {
      if (!w.from) return [{ ...w, rows: w.results ? resultsOf(results[0], w.id) : [] }];
      const { items, problem } = ticksOf(w.from, results);
      if (problem) ctx.warn(`The checklist "${w.label}": ${problem}`);
      return [{ ...w, items, ...(problem ? { problem } : {}) }];
    },
    watch: (w) => watchOf(w.from),
  },
});
