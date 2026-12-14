type Obj = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : undefined);

import { readDate, today } from '../dates';

/** Palette for marked days. */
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
  /** `2027-03`, as the series wrote it; absent for whichever month it is on the player's clock. */
  month?: string;
  title?: string;
  /** As the series wrote them, read against the month when it's drawn. */
  days: Obj[];
  detail?: string;
};

/** The month shown: the one the series gave, else the player's current month. Local midnight on its first day. */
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
      if (d && d.precision === 'day' && d.date.getFullYear() === first.getFullYear() && d.date.getMonth() === first.getMonth())
        day = d.date.getDate();
    }
    if (!day || day < 1 || day > last || !Number.isInteger(day)) continue;
    const c = o.colour ?? o.color;
    out.push({ day, text: str(o.text), colour: DAY_COLOURS[String(c)] ?? DAY_COLOURS.red!, detail: str(o.detail) });
  }
  return out.sort((a, b) => a.day - b.day);
}
