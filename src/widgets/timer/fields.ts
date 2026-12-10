import { dayOf, defineWidget, num, resultsCall, resultsOf, str, type ResultRow } from '../kit';

export type TimerBody = {
  /** How long a session lasts. */
  minutes: number;
  detail?: string;
  /** The CSV each finished or stopped session is added to, and read back from. */
  results?: string;
  /** What this timer wrote to `results` before. Set when the world loads, never by a level. */
  rows?: ResultRow[];
};

export const FINISHED = 'finished';
export const STOPPED = 'stopped';

/** Today's sessions, oldest first, and their minutes added up. */
export function today(rows: ResultRow[], now: number | Date = Date.now()): { sessions: Array<{ date: string; minutes: number; finished: boolean }>; minutes: number } {
  const day = dayOf(now);
  const sessions = rows
    .filter((r) => (r.item === FINISHED || r.item === STOPPED) && dayOf(r.date) === day && Number.isFinite(Number(r.result)))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((r) => ({ date: r.date, minutes: Number(r.result), finished: r.item === FINISHED }));
  return { sessions, minutes: sessions.reduce((n, s) => n + s.minutes, 0) };
}

/** `mm:ss`, or `h:mm:ss` past an hour. */
export function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, '0');
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export default defineWidget<TimerBody>({
  type: 'timer',
  mount: 'table',
  label: 'Timer',
  verb: 'Use',
  top: 0.24,
  about:
    'A desk timer for a session of so many minutes: start, pause and stop it in the panel. A finished or stopped session is a line in `results` with the minutes done. It keeps running with the panel closed, its time showing on the timer, but a session the page is closed on is not kept.',
  fields: {
    label: 'What the session is for, on the timer and in the prompt.',
    minutes: 'How long a session lasts, from 1 to 240.',
    detail: 'Markdown, in the panel.',
    results: 'A CSV path. One line per session: `item` is `finished` or `stopped`, `result` the whole minutes done. A session stopped under a minute isn’t written. The panel shows today’s sessions from it.',
  },
  example: { type: 'timer', label: 'Piano practice', minutes: 20, results: '/results/practice.csv' },
  read(o, refuse) {
    const minutes = num(o.minutes);
    if (minutes === undefined) return null;
    if (minutes < 1 || minutes > 240) return refuse('A timer’s `minutes` is from 1 to 240.');
    return { minutes: Math.round(minutes), detail: str(o.detail), results: str(o.results) };
  },
  hydrate: {
    calls: (w) => (w.results ? [resultsCall(w.results)] : []),
    apply: (w, [r]) => [{ ...w, rows: w.results ? resultsOf(r, w.id) : [] }],
  },
});
