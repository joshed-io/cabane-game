import { defineWidget, num, resultsCall, resultsOf, str, type ResultRow } from '../kit';

export type SlateBody = {
  /** A small heading chalked above the line, such as "Top of mind". */
  title?: string;
  /** The question above the box in the panel, and the `item` of each line. Default: the title. */
  prompt?: string;
  /** What it says before anything has been written, or when there's no `results`. */
  text?: string;
  /** How many earlier lines the panel lists. */
  show: number;
  detail?: string;
  /** The CSV each line is added to, and read back from. Without it, nothing can be written. */
  results?: string;
  /** What this slate wrote to `results` before. Set when the world loads, never by a level. */
  rows?: ResultRow[];
};

/** The `item` of each line: the prompt, else the title, else this. */
export const itemOf = (w: { prompt?: string; title?: string }): string => w.prompt ?? w.title ?? 'slate';

/**
 * What the slate says now: the newest line written on it, or null when none has been.
 * A line with an empty `result` is a wipe: the slate is blank since then.
 */
export const currentLine = (rows: ResultRow[]): ResultRow | null =>
  rows.reduce<ResultRow | null>((last, r) => (!last || r.date >= last.date ? r : last), null);

/** What the wall shows: the newest line and when it was written, the level's `text`, or nothing (a blank slate). */
export function onSlate(w: { results?: string; text?: string }, rows: ResultRow[]): { text: string; since?: string } | null {
  const line = w.results ? currentLine(rows) : null;
  if (line) return line.result.trim() ? { text: line.result, since: line.date } : null;
  return w.text ? { text: w.text } : null;
}

/** Every line, newest first, the one on the slate included. */
export const newestFirst = (rows: ResultRow[]): ResultRow[] => [...rows].sort((a, b) => b.date.localeCompare(a.date));

/** "11 December", with the year when it isn't this one. */
export function sinceDay(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
}

export default defineWidget<SlateBody>({
  type: 'slate',
  mount: 'wall',
  sizes: true,
  label: 'Slate',
  verb: 'Write on',
  top: (span) => (span === 2 ? 0.7 : 0.52),
  about:
    'A chalk slate on the wall that says the last line written on it, chalked as large as it fits, with when it was written. Open it to write a new line, or wipe it; the earlier lines are listed below, newest first.',
  fields: {
    title: 'A small heading chalked above the line, such as “Top of mind”.',
    prompt: 'The question above the box, such as “What’s top of mind here?”. Each line’s `item`. Default: the title.',
    text: 'What it says before anything has been written, and when there is no `results`. Without it a blank slate shows its title alone, faintly.',
    results: 'A CSV path. One line per writing: the text is the `result`, quoted when it holds commas, quotes or line breaks; an empty `result` wipes the slate. Several slates can share one file. Without it, the slate can’t be written on.',
    show: 'How many earlier lines the panel lists. Default 10, at most 50.',
    detail: 'Markdown, above the box.',
    size: '`large` or `small`. One face reads at up to about 6 words, a large one about 12.',
  },
  example: {
    type: 'slate',
    title: 'Top of mind',
    prompt: 'What’s top of mind here?',
    text: 'Finish the shed roof before the rain',
    results: '/results/top-of-mind.csv',
  },
  read(o) {
    const show = num(o.show);
    return {
      title: str(o.title),
      prompt: str(o.prompt),
      text: str(o.text),
      show: show === undefined ? 10 : Math.max(1, Math.min(50, Math.round(show))),
      detail: str(o.detail),
      results: str(o.results),
    };
  },
  hydrate: {
    calls: (w) => (w.results ? [resultsCall(w.results)] : []),
    apply: (w, [r]) => [{ ...w, rows: w.results ? resultsOf(r, w.id) : [] }],
  },
});
