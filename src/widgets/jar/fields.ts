import { defineWidget, hex, num, str } from '../kit';

export type JarBody = { value: number; max: number; unit?: string; colour?: string; detail?: string };

export default defineWidget<JarBody>({
  type: 'jar',
  mount: 'table',
  label: 'Jar',
  verb: 'Look at',
  top: 0.3,
  about: 'A glass jar filled as far as a count has come, for a streak or anything counted towards a number. Its label gives the count; opened, it shows the number and the detail.',
  fields: {
    label: 'What it counts, on the jar’s label.',
    value: 'The count. Needed.',
    max: 'What fills it. Default 30.',
    unit: 'Said after the number: `days`.',
    colour: 'What fills it, `#rrggbb`.',
    detail: 'Markdown, in the panel.',
  },
  example: { type: 'jar', label: 'Days in a row', value: 12, max: 30, unit: 'days', colour: '#d9a441', detail: 'Twelve days of French in a row. The best so far is **19**.' },
  read(o) {
    const value = num(o.value);
    if (value === undefined) return null;
    const max = num(o.max);
    return { value, max: max && max > 0 ? max : 30, unit: str(o.unit), colour: hex(o.colour) ?? hex(o.color), detail: str(o.detail) };
  },
});
