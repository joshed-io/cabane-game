import { defineWidget, isObj, str } from '../kit';

export type CalendarDate = { date: string; text: string; detail?: string };
export type CalendarBody = { title?: string; dates: CalendarDate[] };

const DAY = 86_400_000;

/** A `2027-01-15` date as that day where the player is; anything else as `Date` reads it. */
export function dateOf(date: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(date);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Days from today to a date: 0 today, 1 tomorrow, negative once it's gone by. */
export function daysTo(date: string, now = new Date()): number {
  const d = dateOf(date);
  if (!d) return Number.NaN;
  const a = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const b = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.round((a - b) / DAY);
}

/** The dates in order, and the nearest one still to come. */
export function upcoming(dates: CalendarDate[], now = new Date()): { sorted: CalendarDate[]; next?: CalendarDate } {
  const sorted = [...dates].sort((a, b) => dateOf(a.date)!.getTime() - dateOf(b.date)!.getTime());
  return { sorted, next: sorted.find((d) => daysTo(d.date, now) >= 0) };
}

export default defineWidget<CalendarBody>({
  type: 'calendar',
  mount: 'table',
  label: 'Calendar',
  verb: 'Look at',
  top: 0.24,
  about:
    'A desk calendar showing the nearest date to come and what it is. Opened, it lists every date in order. A date today or tomorrow makes it need attention by itself.',
  fields: {
    title: 'Its name, on the panel.',
    dates: '`[{ date, text, detail }]`: `date` as `2027-01-15`, `text` a few words, `detail` Markdown in the panel. `date` and `text` are needed.',
  },
  example: {
    type: 'calendar',
    title: 'Coming up',
    dates: [
      { date: '2027-01-15', text: 'Passport renewal', detail: 'Bring the **old passport** and two photos.' },
      { date: '2027-02-03', text: 'Mock test' },
      { date: '2027-03-21', text: 'Shelf goes up', detail: 'Oak, if the budget holds.' },
    ],
  },
  read(o, refuse) {
    if (!Array.isArray(o.dates)) return null;
    const dates = o.dates.flatMap((d): CalendarDate[] => (isObj(d) && str(d.date) && dateOf(str(d.date)!) && str(d.text) ? [{ date: str(d.date)!.trim(), text: str(d.text)!, detail: str(d.detail) }] : []));
    if (!dates.length) return refuse('A calendar needs `dates`: `[{ "date": "2027-01-15", "text": "…" }]`.');
    return { title: str(o.title), dates };
  },
  attention(w) {
    const { next } = upcoming(w.dates);
    if (!next) return null;
    const n = daysTo(next.date);
    return n === 0 ? `today: ${next.text}` : n === 1 ? `tomorrow: ${next.text}` : null;
  },
});
