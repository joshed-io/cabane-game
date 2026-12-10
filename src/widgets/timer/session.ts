import { useEffect, useState } from 'react';
import { FINISHED, STOPPED, type TimerBody } from './fields';
import { writeResult } from '../../ui/kit';
import type { Source } from '../../source/types';
import type { Widget } from '../kit';

// A timer's session lives here, outside its panel, so it keeps running when
// the panel closes and the timer in the room can show it. It lasts as long as
// the page: a session the page is closed on is not written.

export type Session = {
  /** How long it was set for. */
  total: number;
  /** Time run before the latest start. */
  ran: number;
  /** When it was last started or resumed; null while paused. */
  since: number | null;
};

const sessions = new Map<string, Session>();
const ends = new Map<string, ReturnType<typeof setTimeout>>();
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

export const elapsed = (s: Session, now = Date.now()): number => s.ran + (s.since === null ? 0 : now - s.since);
export const left = (s: Session, now = Date.now()): number => Math.max(0, s.total - elapsed(s, now));

type Owner = { widget: Widget<TimerBody>; source: Source };

function arm(id: string, owner: Owner) {
  clearTimeout(ends.get(id));
  const s = sessions.get(id);
  if (!s || s.since === null) return;
  ends.set(
    id,
    setTimeout(() => finish(owner, FINISHED), left(s) + 50),
  );
}

function finish({ widget, source }: Owner, how: typeof FINISHED | typeof STOPPED) {
  const s = sessions.get(widget.id);
  if (!s) return;
  clearTimeout(ends.get(widget.id));
  sessions.delete(widget.id);
  tell();
  const minutes = Math.round(Math.min(elapsed(s), s.total) / 60_000);
  if (minutes >= 1) void writeResult(source, widget, how, String(minutes));
}

export const timer = {
  start(owner: Owner) {
    const id = owner.widget.id;
    const s = sessions.get(id);
    if (s && s.since !== null) return;
    sessions.set(id, s ? { ...s, since: Date.now() } : { total: owner.widget.minutes * 60_000, ran: 0, since: Date.now() });
    arm(id, owner);
    tell();
  },
  pause(id: string) {
    const s = sessions.get(id);
    if (!s || s.since === null) return;
    clearTimeout(ends.get(id));
    sessions.set(id, { ...s, ran: elapsed(s), since: null });
    tell();
  },
  stop: (owner: Owner) => finish(owner, STOPPED),
};

/** The session of one timer, redrawn every second while it runs. */
export function useSession(id: string): Session | null {
  const [, setTick] = useState(0);
  const s = sessions.get(id) ?? null;
  useEffect(() => {
    const l = () => setTick((n) => n + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  const running = s !== null && s.since !== null;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setTick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [running]);
  return s;
}
