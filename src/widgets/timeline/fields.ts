import { defineWidget, isObj, str } from '../kit';
import { readDate, type Precision } from '../dates';

export type TimelineEvent = { date: string; text: string; detail?: string };

export type TimelineBody = { title?: string; events: TimelineEvent[]; detail?: string };

/** The events with their dates read, oldest first. */
export function dated(w: TimelineBody): Array<TimelineEvent & { at: Date; precision: Precision }> {
  return w.events
    .flatMap((e) => {
      const d = readDate(e.date);
      return d ? [{ ...e, at: d.date, precision: d.precision }] : [];
    })
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}

export default defineWidget<TimelineBody>({
  type: 'timeline',
  mount: 'wall',
  span: 2,
  sizes: true,
  label: 'Timeline',
  verb: 'Read',
  top: (span) => (span === 2 ? 0.62 : 0.55),
  about: 'Events along a line, spaced by their dates, with a red mark for today when it falls between the first and the last. The wall writes as many as stay readable; the panel has them all.',
  fields: {
    title: 'Written along the top.',
    events: '`[{ date, text, detail }]`, in any order. `date` is `2027-03-12`, `2027-03` or `2027`, and is said as precisely as it’s written. `text` is a few words, on the wall; `detail` is Markdown, in the panel.',
    detail: 'Markdown, in the panel under the list.',
    size: '`large` (default, two faces) or `small` (one).',
  },
  example: {
    type: 'timeline',
    title: 'The cabin',
    events: [
      { date: '2024-05', text: 'Land bought' },
      { date: '2025-03-20', text: 'Foundations poured' },
      { date: '2025-11', text: 'Roof on', detail: 'Before the first snow, **just**.' },
      { date: '2026-06', text: 'First night inside' },
      { date: '2028', text: 'The workshop' },
      { date: '2032', text: 'Paid off' },
    ],
  },
  read(o) {
    if (!Array.isArray(o.events)) return null;
    const events = o.events.flatMap((e) => {
      if (!isObj(e)) return [];
      const date = str(e.date) ?? (typeof e.date === 'number' ? String(e.date) : undefined);
      const text = str(e.text) ?? str(e.title) ?? '';
      return date && readDate(date) ? [{ date, text, detail: str(e.detail) }] : [];
    });
    if (!events.length) return null;
    return { title: str(o.title), events, detail: str(o.detail) };
  },
});
