import { defineWidget, num, str } from '../kit';
import { daysBetween, nextAnnual, readDate, today } from '../dates';

export type ClockBody = {
  /** As the level wrote it: `2027-01-15`, or `01-15` for the next one each year. */
  until: string;
  /** Days before `until` from which it needs attention by itself; null never. */
  warn: number | null;
  detail?: string;
};

/** The day it counts to, on the player's clock: the date, or the next time a yearly day comes round. */
export const target = (until: string): Date | null => readDate(until)?.date ?? nextAnnual(until);

/** Days from today to the target: 0 on the day, negative once it's gone. */
export const daysLeft = (w: { until: string }): number | null => {
  const t = target(w.until);
  return t ? daysBetween(today(), t) : null;
};

export default defineWidget<ClockBody>({
  type: 'clock',
  mount: 'wall',
  label: 'Countdown',
  verb: 'Read',
  top: 0.55,
  about: 'A countdown to a date: the days left, large, under what it counts to. From two days before, it needs attention by itself.',
  fields: {
    label: 'What it counts to, written across the top.',
    until: 'The day: `2027-01-15`. Or `01-15` for a day that comes back every year, such as a birthday: it counts to the next one.',
    warn: 'How many days before it needs attention by itself. Default `2`; `0` is only on the day; `false` never. `"attention": false` also turns it off.',
    detail: 'Markdown, in the panel.',
  },
  example: { type: 'clock', label: 'Midsummer', until: '06-21', detail: 'The longest day. `06-21` counts to the next one, so this clock never runs out.' },
  read(o, refuse) {
    const until = str(o.until) ?? (typeof o.until === 'number' ? String(o.until) : undefined);
    if (!until) return null;
    if (!target(until)) return refuse('`until` is a date such as `2027-01-15`, or `01-15` for every year.');
    const warn = o.warn === false || o.attention === false ? null : Math.max(0, Math.round(num(o.warn) ?? 2));
    return { until, warn, detail: str(o.detail) };
  },
  attention(w) {
    const n = daysLeft(w);
    if (n === null || w.warn === null || n < 0 || n > w.warn) return null;
    return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `${n} days left`;
  },
});
