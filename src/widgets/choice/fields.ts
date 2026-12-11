import { fromLabel, readFrom, ticksCalls, ticksOf, watchOf, type From } from '../from';
import { defineWidget, mergeRows, resultsCall, resultsOf, str, type ResultRow } from '../kit';

export type ChoiceBody = {
  question: string;
  options: string[];
  detail?: string;
  /** A Markdown file whose `- [ ]` lines are the options: the one ticked is the pick, and picking ticks it there. */
  from?: From;
  /** With `from`: the option ticked in the file, when the world loaded. Never written by a level. */
  picked?: string;
  /** Why `from` gave no options. Set when the world loads. */
  problem?: string;
  /** Without `from`: the CSV the pick is added to, and read back from. */
  results?: string;
  /** What this choice wrote to `results` before. Set when the world loads, never by a level. */
  rows?: ResultRow[];
};

/**
 * The latest pick for this question, if there is one. A pick made for another
 * question (the level reworded it) doesn't count. With `from`, the pick is the
 * line ticked in the file (it has no date), unless this visit picked since.
 */
export function pickOf(w: Pick<ChoiceBody, 'question' | 'from' | 'picked'>, rows: ResultRow[]): { option: string; date: string } | null {
  let last: ResultRow | null = null;
  for (const row of rows) if (row.item === w.question && (!last || row.date >= last.date)) last = row;
  if (last) return last.result ? { option: last.result, date: last.date } : null;
  return w.from && w.picked ? { option: w.picked, date: '' } : null;
}

export default defineWidget<ChoiceBody>({
  type: 'choice',
  mount: 'wall',
  label: 'Choice',
  verb: 'Choose',
  top: 0.55,
  about:
    'A card with a question and two to five answers. The pick is a line in `results`, and the card then shows what was picked and when, read back from it. Or the answers are the `- [ ]` lines of a Markdown file, with `from`, and picking ticks that line in the file. Until it’s answered, it needs attention by itself.',
  fields: {
    question: 'The question, written on the card. A new question is a new choice: the old pick no longer counts.',
    options: 'Two to five answers, as strings. With `from`, the file’s lines are the answers and the level writes none.',
    detail: 'Markdown, under the question in the panel.',
    from: '`{ "file": "/plans/sunday.md" }`, or with `"section"`: the first five `- [ ]` lines are the answers, the ticked one is the pick, and picking ticks it and unticks the others, in the file.',
    results: 'Without `from`, a CSV path. One line per pick: `item` is the question, `result` the answer picked. Picking again adds a line, and the latest counts. Without either, nothing is kept and it never asks for attention.',
  },
  example: {
    type: 'choice',
    question: 'Where shall we go on Sunday?',
    options: ['The lake', 'The market', 'Stay in'],
    detail: 'The forecast says dry until three.',
    results: '/results/choices.csv',
  },
  read(o, refuse) {
    const question = str(o.question) ?? str(o.title);
    if (question && o.from !== undefined) {
      const from = readFrom(o.from);
      if (from?.kind !== 'file') return refuse(`A choice’s \`from\` is a Markdown file whose \`- [ ]\` lines are the answers${from ? `; ${fromLabel(from)} isn’t one` : ''}.`);
      return { question, options: [], detail: str(o.detail), from: { kind: 'file', file: from.file, ...(from.section ? { section: from.section } : {}) } };
    }
    if (!question || !Array.isArray(o.options)) return null;
    const options = [...new Set(o.options.flatMap((x) => (typeof x === 'string' && x.trim() ? [x.trim()] : typeof x === 'number' ? [String(x)] : [])))];
    if (options.length < 2) return refuse('A choice needs at least two `options`.');
    return { question, options: options.slice(0, 5), detail: str(o.detail), results: str(o.results) };
  },
  attention: (w, mine) => ((w.from ? w.options.length > 1 : w.results) && !pickOf(w, mergeRows(w.rows ?? [], mine ?? [])) ? 'Not answered yet' : null),
  hydrate: {
    calls: (w) => (w.from ? ticksCalls(w.from) : w.results ? [resultsCall(w.results)] : []),
    apply(w, results, ctx) {
      if (!w.from) return [{ ...w, rows: w.results ? resultsOf(results[0], w.id) : [] }];
      const { items, problem: why } = ticksOf(w.from, results);
      const options = items.slice(0, 5);
      const problem = why ?? (options.length < 2 ? `${fromLabel(w.from)} needs at least two \`- [ ]\` lines to choose between.` : undefined);
      if (problem) ctx.warn(`The choice "${w.label}": ${problem}`);
      const picked = options.find((i) => i.done)?.text;
      return [{ ...w, options: options.map((i) => i.text), ...(picked ? { picked } : {}), ...(problem ? { problem } : {}) }];
    },
    watch: (w) => watchOf(w.from),
  },
});
