import { defineWidget, hex, num, str } from '../kit';

export type ProgressBody = { value: number; goal: number; unit?: string; colour?: string; detail?: string };

/** `34 of 50 km`, as the wall and the panel write it. */
export const fmt = (v: number): string => (Number.isInteger(v) ? v.toLocaleString() : (Math.round(v * 10) / 10).toLocaleString());
export const ofGoal = (w: ProgressBody): string => `${fmt(w.value)} of ${fmt(w.goal)}${w.unit ? ` ${w.unit}` : ''}`;
export const share = (w: ProgressBody): number => (w.goal > 0 ? Math.max(0, w.value / w.goal) : 0);

export default defineWidget<ProgressBody>({
  type: 'progress',
  mount: 'wall',
  sizes: true,
  label: 'Progress',
  verb: 'Check',
  top: (span) => (span === 2 ? 0.42 : 0.4),
  about: 'A long bar filling towards a goal, with its numbers written out: “34 of 50 km”. Unlike a `gauge`, it is wide and says the figures in words.',
  fields: {
    label: 'What it measures, written above the bar.',
    value: 'Where it stands.',
    goal: 'Where it’s going. Past it, the bar is full and says so.',
    unit: 'Said after the numbers.',
    colour: 'A `#rrggbb` for the bar. Default: green.',
    detail: 'Markdown, in the panel.',
    size: '`large` (two faces) or `small` (default, one).',
  },
  example: { type: 'progress', label: 'Firewood stacked', value: 34, goal: 50, unit: 'logs', detail: 'Sixteen to go before the first frost.' },
  read(o, refuse) {
    const value = num(o.value);
    const goal = num(o.goal ?? o.max);
    if (value === undefined) return null;
    if (goal === undefined || goal <= 0) return refuse('A progress bar needs a `goal` above zero.');
    return { value, goal, unit: str(o.unit), colour: hex(o.colour ?? o.color), detail: str(o.detail) };
  },
});
