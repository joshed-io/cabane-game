import { fromLabel, linesCalls, linesOf, readFrom, watchOf, type From, type Line } from '../from';
import { defineWidget, num, resultsCall, resultsOf, str, type ResultRow } from '../kit';

export type JournalBody = {
  title?: string;
  /** The question above the field, and the `item` of each line. */
  prompt?: string;
  /** How many of the last entries the panel shows. */
  show: number;
  detail?: string;
  /** The Markdown file each entry is added to as a dated line, and read back from. */
  from?: From;
  /** Why `from` couldn't be read. Set when the world loads. */
  problem?: string;
  /** Without `from`: the CSV each entry is added to, and read back from. */
  results?: string;
  /** What was written before, from `from` or `results`. Set when the world loads, never by a level. */
  rows?: ResultRow[];
};

/** What each entry is filed under: the prompt, or `entry` without one. */
export const itemOf = (w: { prompt?: string }): string => w.prompt ?? 'entry';

/** The lines of a file as the rows the notebook shows. A line's time is on the writer's clock, to the minute. */
export const lineRows = (lines: Line[], w: { id: string; prompt?: string }): ResultRow[] =>
  lines.flatMap((l) => {
    const t = new Date(l.date).getTime();
    return Number.isNaN(t) ? [] : [{ date: new Date(t).toISOString(), widget: w.id, item: itemOf(w), result: l.text }];
  });

/** A moment with its seconds taken off: the time a line written now carries once it is read back from its file. */
export const toMinute = (at: number = Date.now()): number => Math.floor(at / 60_000) * 60_000;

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
    'An open notebook on a table. Type a line in the panel and it’s added, with the date and time, to the end of the Markdown file `from` names, where it reads as a list anyone can open; the last few entries are read back under the field, and the newest is written on the page. Without `from`, entries go to a `results` CSV.',
  fields: {
    title: 'The notebook’s name.',
    prompt: 'The question above the field, such as “What went well today?”. Each line’s `item` is the prompt; `entry` without one.',
    show: 'How many of the last entries the panel shows. Default 5, at most 20.',
    detail: 'Markdown, above the field.',
    from: '`{ "file": "/journal/good-things.md" }`: each entry is added to the end of that file as `- **2026-12-11 14:02** the text`, and the file is made when it isn’t there. Nothing else in the file is touched.',
    results: 'Without `from`, a CSV path. One line per entry: the text typed is the `result`, quoted when it holds commas, quotes or line breaks. Without either, nothing is kept.',
  },
  example: { type: 'journal', title: 'Day book', prompt: 'One good thing about today?', from: { file: '/lists/day-book.md' } },
  read(o, refuse) {
    const show = num(o.show);
    const from = o.from === undefined ? undefined : readFrom(o.from);
    if (o.from !== undefined && from?.kind !== 'file') return refuse(`A journal’s \`from\` is a Markdown file, \`{ "file": "/a/notebook.md" }\`${from ? `; ${fromLabel(from)} isn’t one` : ''}.`);
    return {
      title: str(o.title),
      prompt: str(o.prompt),
      show: show === undefined ? 5 : Math.max(1, Math.min(20, Math.round(show))),
      detail: str(o.detail),
      ...(from ? { from } : {}),
      results: str(o.results),
    };
  },
  hydrate: {
    calls: (w) => (w.from ? linesCalls(w.from) : w.results ? [resultsCall(w.results)] : []),
    apply(w, results, ctx) {
      if (!w.from) return [{ ...w, rows: w.results ? resultsOf(results[0], w.id) : [] }];
      const { lines, problem } = linesOf(w.from, results);
      if (problem) ctx.warn(`The journal "${w.label}": ${problem}`);
      return [{ ...w, rows: lineRows(lines, w), ...(problem ? { problem } : {}) }];
    },
    watch: (w) => watchOf(w.from),
  },
});
