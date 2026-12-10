// Dates as a level writes them, read on the player's own clock. Shared by the
// widgets that count days or draw a calendar (clock, month, timeline). Like
// kit.ts, it runs in Node too, so it imports nothing.
//
// A level writes `2027-01-15` and means that day where the player is, not
// midnight in London: so every date here is a local midnight, never Date.parse.

const DAY = 86_400_000;

/** Today, at local midnight. */
export const today = (now = new Date()): Date => new Date(now.getFullYear(), now.getMonth(), now.getDate());

/** `2026-12-10`, for today: a key that changes when the day does. */
export const todayKey = (): string => isoDay(today());

export const isoDay = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** How precisely a date was written: `2027`, `2027-03` or `2027-03-12`. */
export type Precision = 'year' | 'month' | 'day';

/**
 * A date a level wrote: `2027-03-12` (a time after it is ignored), `2027-03` or `2027`.
 * Its local midnight on the first day it covers, and how precise it was; null for anything else.
 */
export function readDate(v: unknown): { date: Date; precision: Precision } | null {
  const s = typeof v === 'number' && Number.isInteger(v) && v > 999 ? String(v) : typeof v === 'string' ? v.trim() : '';
  const m = /^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?(?:[T ].*)?$/.exec(s);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = m[2] ? Number(m[2]) : 1;
  const d = m[3] ? Number(m[3]) : 1;
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const date = new Date(y, mo - 1, d);
  if (date.getMonth() !== mo - 1) return null; // 31 February
  return { date, precision: m[3] ? 'day' : m[2] ? 'month' : 'year' };
}

/** `12-25`: a day that comes back every year. The next one from today, today included. */
export function nextAnnual(v: unknown, from = today()): Date | null {
  const m = typeof v === 'string' ? /^(?:--)?(\d{1,2})-(\d{1,2})$/.exec(v.trim()) : null;
  if (!m) return null;
  const mo = Number(m[1]) - 1;
  const d = Number(m[2]);
  if (mo < 0 || mo > 11 || d < 1 || d > 31) return null;
  for (const y of [from.getFullYear(), from.getFullYear() + 1, from.getFullYear() + 2, from.getFullYear() + 3, from.getFullYear() + 4]) {
    const at = new Date(y, mo, d);
    if (at.getMonth() === mo && at >= from) return at; // 29 February waits for a leap year
  }
  return null;
}

/** Whole days from `a` to `b`, both local dates; summer time doesn't shift it. */
export const daysBetween = (a: Date, b: Date): number => Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / DAY);

/** A date said as precisely as it was written: `2027`, `Mar 2027`, `12 Mar 2027`. */
export function sayDate(d: Date, precision: Precision = 'day', withYear = true): string {
  if (precision === 'year') return String(d.getFullYear());
  return d.toLocaleDateString([], { day: precision === 'day' ? 'numeric' : undefined, month: 'short', year: withYear || precision === 'month' ? 'numeric' : undefined });
}
