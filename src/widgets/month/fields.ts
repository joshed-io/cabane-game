import { defineWidget, hex, isObj, str, type Obj } from '../kit';
import { readDate, today } from '../dates';

/** Names a level can write for a marked day's colour, besides a `#rrggbb`. */
export const DAY_COLOURS: Record<string, string> = {
  red: '#d0553f',
  orange: '#e39a3b',
  yellow: '#ecc94b',
  green: '#6fae6a',
  blue: '#5f8fc8',
  purple: '#9a72c0',
  pink: '#e58fb0',
  grey: '#9a9184',
};

export type MarkedDay = { day: number; text?: string; colour: string; detail?: string };

export type MonthBody = {
  /** `2027-03`, as the level wrote it; absent for whichever month it is on the player's clock. */
  month?: string;
  title?: string;
  /** As the level wrote them, read against the month when it's drawn. */
  days: Obj[];
  detail?: string;
};

/** The month shown: the one the level gave, else the player's current month. Local midnight on its first day. */
export function shownMonth(w: { month?: string }): Date {
  const given = w.month ? readDate(w.month) : null;
  const d = given?.date ?? today();
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

/**
 * The marked days that fall in the shown month, in order. A `date` is `2027-03-12`,
 * or just the day's number (`12`), which means that day of whichever month is shown.
 */
export function markedDays(w: MonthBody): MarkedDay[] {
  const first = shownMonth(w);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const out: MarkedDay[] = [];
  for (const o of w.days) {
    const raw = o.date ?? o.day;
    let day: number | undefined;
    if (typeof raw === 'number' || (typeof raw === 'string' && /^\d{1,2}$/.test(raw.trim()))) day = Number(raw);
    else {
      const d = readDate(raw);
      if (d && d.precision === 'day' && d.date.getFullYear() === first.getFullYear() && d.date.getMonth() === first.getMonth()) day = d.date.getDate();
    }
    if (!day || day < 1 || day > last || !Number.isInteger(day)) continue;
    const c = o.colour ?? o.color;
    out.push({ day, text: str(o.text), colour: hex(c) ?? DAY_COLOURS[String(c)] ?? DAY_COLOURS.red!, detail: str(o.detail) });
  }
  return out.sort((a, b) => a.day - b.day);
}

export default defineWidget<MonthBody>({
  type: 'month',
  mount: 'wall',
  label: 'Calendar',
  verb: 'Read',
  top: 0.72,
  about: 'A wall calendar of one month, weeks from Monday, with days marked in colour and today ringed. The first marked days are written under the grid; the panel lists them all.',
  fields: {
    month: 'Which month: `2027-03`. Default: the player’s current month, so it turns over by itself.',
    title: 'Written small above the month’s name.',
    days: '`[{ date, text, colour, detail }]`. `date` is `2027-03-12`, or just the day’s number (`12`) for that day of whichever month is shown. Days in other months are left out.',
    'days[].colour': '`red` (default), `orange`, `yellow`, `green`, `blue`, `purple`, `pink`, `grey`, or a `#rrggbb`.',
    detail: 'Markdown, in the panel under the list.',
  },
  example: {
    type: 'month',
    title: 'The workshop',
    days: [
      { date: 3, text: 'Wood delivered', colour: 'green' },
      { date: 14, text: 'Open day', colour: 'blue', detail: 'Doors at **ten**. Day numbers mean that day of the month shown, so this calendar is never out of date.' },
      { date: 22, text: 'Varnish dry', colour: 'yellow' },
      { date: 28, text: 'Rent', colour: 'red' },
    ],
  },
  read(o) {
    const days = Array.isArray(o.days) ? o.days.flatMap((d) => (isObj(d) ? [d] : typeof d === 'number' || typeof d === 'string' ? [{ date: d }] : [])) : [];
    const month = str(o.month);
    return { month: month && readDate(month) ? month : undefined, title: str(o.title), days, detail: str(o.detail) };
  },
});
