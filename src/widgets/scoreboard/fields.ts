import { defineWidget, isObj, num, str } from '../kit';

export type Figure = { value: string; label: string; unit?: string; detail?: string };

export type ScoreboardBody = { title?: string; figures: Figure[]; detail?: string };

/** A figure's value as it's written on the board: a number as it is, or a few characters such as `3:42`. */
const value = (v: unknown): string | undefined => {
  const n = num(v);
  if (n !== undefined) return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
  return str(v)?.trim();
};

export default defineWidget<ScoreboardBody>({
  type: 'scoreboard',
  mount: 'wall',
  span: 2,
  sizes: true,
  label: 'Scoreboard',
  verb: 'Read',
  top: (span) => (span === 2 ? 0.6 : 0.62),
  about: 'A lit board of up to four large figures, each with its label under it and an optional unit, read from across the room. The panel repeats them with their detail.',
  fields: {
    title: 'Written along the top.',
    figures: '`[{ value, label, unit, detail }]`. `value` is a number, or a few characters such as `3:42`. The first four are on the board; the panel has all of them.',
    detail: 'Markdown, in the panel under the figures.',
    size: '`large` (default, two faces, figures side by side) or `small` (one face, two by two).',
  },
  example: {
    type: 'scoreboard',
    title: 'This season',
    figures: [
      { value: 14, label: 'Walks' },
      { value: 212, label: 'Distance', unit: 'km' },
      { value: '3:42', label: 'Longest', unit: 'h', detail: 'Over the ridge and back by the lake.' },
      { value: 9, label: 'Summits' },
    ],
  },
  read(o) {
    if (!Array.isArray(o.figures)) return null;
    const figures = o.figures.flatMap((f) => {
      if (!isObj(f)) return [];
      const v = value(f.value);
      return v === undefined ? [] : [{ value: v, label: str(f.label) ?? '', unit: str(f.unit), detail: str(f.detail) }];
    });
    if (!figures.length) return null;
    return { title: str(o.title), figures, detail: str(o.detail) };
  },
});
