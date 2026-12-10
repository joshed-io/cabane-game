import { defineWidget, mergeRows, resultsCall, resultsOf, str, type ResultRow } from '../kit';

export type ChoiceBody = {
  question: string;
  options: string[];
  detail?: string;
  /** The CSV the pick is added to, and read back from. */
  results?: string;
  /** What this choice wrote to `results` before. Set when the world loads, never by a level. */
  rows?: ResultRow[];
};

/** The latest pick for this question, if there is one. A pick made for another question (the level reworded it) doesn't count. */
export function pickOf(w: Pick<ChoiceBody, 'question'>, rows: ResultRow[]): { option: string; date: string } | null {
  let last: ResultRow | null = null;
  for (const row of rows) if (row.item === w.question && (!last || row.date >= last.date)) last = row;
  return last ? { option: last.result, date: last.date } : null;
}

export default defineWidget<ChoiceBody>({
  type: 'choice',
  mount: 'wall',
  label: 'Choice',
  verb: 'Choose',
  top: 0.55,
  about:
    'A card with a question and two to five answers. The pick is a line in `results`, and the card then shows what was picked and when, read back from it. Until it’s answered, it needs attention by itself.',
  fields: {
    question: 'The question, written on the card. A new question is a new choice: the old pick no longer counts.',
    options: 'Two to five answers, as strings.',
    detail: 'Markdown, under the question in the panel.',
    results: 'A CSV path. One line per pick: `item` is the question, `result` the answer picked. Picking again adds a line, and the latest counts. Without it, nothing is kept and it never asks for attention.',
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
    if (!question || !Array.isArray(o.options)) return null;
    const options = [...new Set(o.options.flatMap((x) => (typeof x === 'string' && x.trim() ? [x.trim()] : typeof x === 'number' ? [String(x)] : [])))];
    if (options.length < 2) return refuse('A choice needs at least two `options`.');
    return { question, options: options.slice(0, 5), detail: str(o.detail), results: str(o.results) };
  },
  attention: (w, mine) => (w.results && !pickOf(w, mergeRows(w.rows ?? [], mine ?? [])) ? 'Not answered yet' : null),
  hydrate: {
    calls: (w) => (w.results ? [resultsCall(w.results)] : []),
    apply: (w, [r]) => [{ ...w, rows: w.results ? resultsOf(r, w.id) : [] }],
  },
});
