import { defineWidget, num, resultsCall, resultsOf, str, type ResultRow } from '../kit';

export type JournalBody = {
  title?: string;
  /** The question above the field, and the `item` of each line. */
  prompt?: string;
  /** How many of the last entries the panel shows. */
  show: number;
  detail?: string;
  /** The CSV each entry is added to, and read back from. */
  results?: string;
  /** What this journal wrote to `results` before. Set when the world loads, never by a level. */
  rows?: ResultRow[];
};

/** The longest entry kept, in characters. */
export const MAX_ENTRY = 2000;

/** The last `n` entries, newest first. */
export const lastEntries = (rows: ResultRow[], n: number): ResultRow[] =>
  [...rows]
    .filter((r) => r.result.trim())
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, n);

/** What a typed entry becomes: trimmed, and no longer than `MAX_ENTRY`. Empty means nothing is written. */
export const cleanEntry = (text: string): string => text.replace(/\r\n?/g, '\n').trim().slice(0, MAX_ENTRY);

export default defineWidget<JournalBody>({
  type: 'journal',
  mount: 'table',
  label: 'Journal',
  verb: 'Write in',
  top: 0.12,
  about:
    'An open notebook on a table. Type a line in the panel and it’s added to `results`; the last few entries are read back under the field, and the newest is written on the page.',
  fields: {
    title: 'The notebook’s name.',
    prompt: 'The question above the field, such as “What went well today?”. Each line’s `item` is the prompt; `entry` without one.',
    show: 'How many of the last entries the panel shows. Default 5, at most 20.',
    detail: 'Markdown, above the field.',
    results: 'A CSV path. One line per entry: the text typed is the `result`, quoted when it holds commas, quotes or line breaks. Without it, nothing is kept.',
  },
  example: { type: 'journal', title: 'Day book', prompt: 'One good thing about today?', results: '/results/day-book.csv' },
  read(o) {
    const show = num(o.show);
    return {
      title: str(o.title),
      prompt: str(o.prompt),
      show: show === undefined ? 5 : Math.max(1, Math.min(20, Math.round(show))),
      detail: str(o.detail),
      results: str(o.results),
    };
  },
  hydrate: {
    calls: (w) => (w.results ? [resultsCall(w.results)] : []),
    apply: (w, [r]) => [{ ...w, rows: w.results ? resultsOf(r, w.id) : [] }],
  },
});
