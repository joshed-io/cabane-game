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
  const sorted = dates.filter((d) => dateOf(d.date)).sort((a, b) => dateOf(a.date)!.getTime() - dateOf(b.date)!.getTime());
  return { sorted, next: sorted.find((d) => daysTo(d.date, now) >= 0) };
}
