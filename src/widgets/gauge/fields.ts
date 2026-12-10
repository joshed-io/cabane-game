import { defineWidget, num, str } from '../kit';

export type GaugeBody = { value: number; max?: number; unit?: string; detail?: string };

export default defineWidget<GaugeBody>({
  type: 'gauge',
  mount: 'wall',
  label: 'Gauge',
  verb: 'Check',
  top: 0.45,
  about: 'A dial: one number against a maximum.',
  fields: { label: 'What it measures, written under the dial.', value: 'The number.', max: 'The end of the scale.', unit: 'Said after the number.', detail: 'Markdown, in the panel.' },
  example: { type: 'gauge', label: 'Streak', value: 12, max: 30, unit: 'days', detail: 'Twelve days in a row. The best so far is **19**.' },
  read(o) {
    const value = num(o.value);
    if (value === undefined) return null;
    return { value, max: num(o.max), unit: str(o.unit), detail: str(o.detail) };
  },
});
