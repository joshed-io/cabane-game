import { dayOf, defineWidget, isObj, oneOf, resultsCall, resultsOf, str, type ResultRow } from '../kit';

export type CheckItem = { id: string; text: string; detail?: string };

export type ChecklistBody = {
  title?: string;
  items: CheckItem[];
  /** The CSV each tick and untick is added to, and read back from. */
  results?: string;
  /** `daily`: only today's ticks count, for a routine. */
  resets?: 'daily';
  detail?: string;
  /** What this checklist wrote to `results` before. Set when the world loads, never by a level. */
  rows?: ResultRow[];
};

export const TICKED = 'ticked';
export const UNTICKED = 'unticked';

/** The items ticked now: each item's last line wins, and with `resets: "daily"` only today's lines count. */
export function tickedIds(w: Pick<ChecklistBody, 'items' | 'resets'>, rows: ResultRow[], now: number | Date = Date.now()): Set<string> {
  const today = dayOf(now);
  const ids = new Set(w.items.map((i) => i.id));
  const ticked = new Set<string>();
  for (const row of [...rows].sort((a, b) => a.date.localeCompare(b.date))) {
    if (!ids.has(row.item) || (w.resets === 'daily' && dayOf(row.date) !== today)) continue;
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
    'A clipboard of things to tick. Each tick or untick in the panel is a line in `results`, and the ticks are read back from it, so they show on any device. With `resets: "daily"` it starts clear each day, for a routine.',
  fields: {
    title: 'Written at the top of the sheet.',
    items: '`[{ id, text, detail }]`, or bare strings. `id` is what the lines name, so the text can change without losing its ticks; without one, the text is the id. `detail` is Markdown, in the panel.',
    results: 'A CSV path. A line per tick or untick: `item` is the id, `result` is `ticked` or `unticked`. Without it, ticks last until the page closes.',
    resets: '`daily`: only today’s ticks count (the player’s own calendar). Otherwise a tick stays until it’s unticked.',
    detail: 'Markdown, above the items in the panel.',
  },
  example: {
    type: 'checklist',
    title: 'Morning',
    resets: 'daily',
    results: '/results/morning.csv',
    items: [
      { id: 'water', text: 'A glass of water' },
      { id: 'stretch', text: 'Ten minutes of stretching', detail: 'Back, hips, shoulders.' },
      { id: 'walk', text: 'A walk round the block' },
      { id: 'plan', text: 'Three things for today' },
    ],
  },
  read(o, refuse) {
    if (!Array.isArray(o.items)) return null;
    const list = items(o.items);
    if (!list.length) return refuse('A checklist needs `items`: strings, or `{ id, text }`.');
    return { title: str(o.title), items: list, results: str(o.results), resets: oneOf(['daily'] as const, o.resets), detail: str(o.detail) };
  },
  hydrate: {
    calls: (w) => (w.results ? [resultsCall(w.results)] : []),
    apply: (w, [r]) => [{ ...w, rows: w.results ? resultsOf(r, w.id) : [] }],
  },
});
