import { defineWidget, isObj, str } from '../kit';
import { resultLines, resultsCall } from '../answerphone/results';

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

export default defineWidget<TrayBody>({
  type: 'tray',
  mount: 'table',
  label: 'In-tray',
  verb: 'Go through',
  top: 0.14,
  about:
    'A tray of papers waiting for a decision. Each is marked in the panel, `yes`, `no` or `later` by default, and with `results` each mark is a line in that file. A paper marked anything but `later` leaves the tray when the cabin next loads. The pile follows the count, and a tray with papers in it needs attention by itself.',
  fields: {
    title: 'Its name, on the panel.',
    items: '`[{ title, detail, file, id }]`. `title` is needed; `detail` is Markdown; `file` a workspace path to read with it; `id` names it in the results, default its title.',
    marks: 'The marks to choose from. Default `["yes", "no", "later"]`.',
    results: 'A CSV path: a `date,widget,item,result` line per mark, the item being the paper’s `id`. The game reads its first 23 KiB to know what was marked.',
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
  attention: (w) => {
    const n = waitingOf(w).length;
    return n ? `${n} to decide` : null;
  },
  hydrate: {
    calls: (w) => (w.results ? [resultsCall(w.results)] : []),
    apply(w, results, ctx) {
      if (!w.results) return [w];
      // The newest mark each paper got, in this tray or another writing to the same file.
      const last = new Map<string, string>();
      for (const l of resultLines(results[0], w.results, ctx)) last.set(l.item, l.result);
      return [{ ...w, waiting: w.items.filter((i) => !last.has(i.id) || last.get(i.id) === LATER).map((i) => i.id) }];
    },
  },
});
