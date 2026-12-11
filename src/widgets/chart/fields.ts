import { defineWidget, isObj, num, str } from '../kit';

export type ChartBody = {
  title?: string;
  values: number[];
  /** One per value, when given. */
  labels?: string[];
  unit?: string;
  draw: 'line' | 'bars';
  /** A level to reach, drawn as a dashed line. */
  goal?: number;
  detail?: string;
};

export default defineWidget<ChartBody>({
  type: 'chart',
  mount: 'wall',
  sizes: true,
  label: 'Chart',
  verb: 'Read',
  top: (span) => (span === 2 ? 0.85 : 0.62),
  about: 'A framed chart: a line or bars, a goal, and the latest figure beside its title. At least two values.',
  fields: {
    title: 'Written along the top.',
    values: 'The numbers, oldest first. With `labels`, one per value.',
    points: 'Or `[{ label, value }]` instead of `values` and `labels`.',
    unit: 'Said after the latest figure.',
    draw: '`line` (default) or `bars`.',
    goal: 'A level to reach, drawn dashed.',
    detail: 'Markdown, in the panel.',
    size: '`large` or `small`.',
  },
  example: { type: 'chart', title: 'Pages read', unit: 'pages', goal: 40, points: [{ label: 'Mon', value: 12 }, { label: 'Tue', value: 30 }, { label: 'Wed', value: 22 }, { label: 'Thu', value: 41 }] },
  read(o) {
    // Either `values` (with optional `labels`), or `points`: [{ label, value }].
    const points = Array.isArray(o.points) ? o.points.flatMap((p) => (isObj(p) && num(p.value) !== undefined ? [{ label: str(p.label) ?? '', value: num(p.value)! }] : [])) : [];
    const values = points.length ? points.map((p) => p.value) : Array.isArray(o.values) ? o.values.flatMap((v) => (num(v) !== undefined ? [num(v)!] : [])) : [];
    if (values.length < 2) return null;
    const given = points.length ? points.map((p) => p.label) : Array.isArray(o.labels) ? o.labels.map((l) => (typeof l === 'string' || typeof l === 'number' ? String(l) : '')) : [];
    const labels = given.length === values.length && given.some(Boolean) ? given : undefined;
    return { title: str(o.title), values, labels, unit: str(o.unit), draw: o.draw === 'bars' ? 'bars' : 'line', goal: num(o.goal), detail: str(o.detail) };
  },
});
