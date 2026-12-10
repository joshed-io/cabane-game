import { defineWidget, isObj, parseResults, resultsCall, str, unwrap, type ResultRow } from '../kit';

export type Paper = { id: string; title: string; detail?: string; file?: string };
export type TrayBody = {
  title?: string;
  items: Paper[];
  marks: string[];
  results?: string;
  /** The papers still waiting: those with no mark yet, or marked `later`. Set when the world loads, never by a level. */
  waiting?: string[];
};

/** The mark that leaves a paper in the tray. */
export const LATER = 'later';
const MARKS = ['yes', 'no', LATER];

/** The papers still in the tray. */
export const waitingOf = (w: TrayBody): Paper[] => (w.waiting ? w.items.filter((i) => w.waiting!.includes(i.id)) : w.items);

/** The papers still in the tray once this visit's marks are counted: a paper's newest mark here decides, `later` keeps it. */
export const waitingAfter = (w: TrayBody, rows: ResultRow[]): Paper[] => {
  if (!rows.length) return waitingOf(w);
  const last = new Map<string, ResultRow>();
  for (const r of rows) if (r.date >= (last.get(r.item)?.date ?? '')) last.set(r.item, r);
  const before = new Set(waitingOf(w).map((i) => i.id));
  return w.items.filter((i) => (last.has(i.id) ? last.get(i.id)!.result === LATER : before.has(i.id)));
};

export default defineWidget<TrayBody>({
  type: 'tray',
  mount: 'table',
  label: 'In-tray',
  verb: 'Go through',
  top: 0.14,
  about:
    'A tray of papers waiting for a decision. Each is marked in the panel, `yes`, `no` or `later` by default, and with `results` each mark is a line in that file. A paper marked anything but `later` leaves the pile, and the count the attention marker goes by, at once. The pile follows the count, and a tray with papers in it needs attention by itself.',
  fields: {
    title: 'Its name, on the panel.',
    items: '`[{ title, detail, file, id }]`. `title` is needed; `detail` is Markdown; `file` a workspace path to read with it; `id` names it in the results, default its title.',
    marks: 'The marks to choose from. Default `["yes", "no", "later"]`.',
    results: 'A CSV path: a `date,widget,item,result` line per mark, the item being the paper’s `id`.',
  },
  example: {
    type: 'tray',
    title: 'To decide',
    results: '/game/decided.csv',
    items: [
      { title: 'Oak or pine for the shelf?', detail: 'Oak is **€40 more** and lasts.', file: '/papers/cutting-list.md' },
      { title: 'Drop the biography from the summer list?' },
      { title: 'Reply to the carpenter', detail: 'A thank-you for the offcuts.', file: '/papers/letter-to-the-carpenter.md' },
    ],
  },
  read(o, refuse) {
    if (!Array.isArray(o.items)) return null;
    const items = o.items.flatMap((i): Paper[] => {
      if (typeof i === 'string' && i.trim()) return [{ id: i.trim(), title: i.trim() }];
      if (isObj(i) && str(i.title)) return [{ id: (str(i.id) ?? str(i.title)!).trim(), title: str(i.title)!, detail: str(i.detail), file: str(i.file) }];
      return [];
    });
    if (!items.length) return refuse('A tray needs `items`: `[{ "title": "…" }]`.');
    const marks = Array.isArray(o.marks) ? o.marks.flatMap((m) => (str(m) ? [str(m)!.trim()] : [])) : [];
    return { title: str(o.title), items, marks: marks.length ? marks : MARKS, results: str(o.results) };
  },
  attention: (w, mine) => {
    const n = waitingAfter(w, mine ?? []).length;
    return n ? `${n} to decide` : null;
  },
  hydrate: {
    calls: (w) => (w.results ? [resultsCall(w.results)] : []),
    apply(w, results) {
      if (!w.results) return [w];
      // The newest mark each paper got, in this tray or another writing to the same file.
      const last = new Map<string, string>();
      for (const l of parseResults(unwrap<{ content: string | null }>(results[0])?.content)) last.set(l.item, l.result);
      return [{ ...w, waiting: w.items.filter((i) => !last.has(i.id) || last.get(i.id) === LATER).map((i) => i.id) }];
    },
  },
});
