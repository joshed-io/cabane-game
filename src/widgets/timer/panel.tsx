import { useEffect, useMemo, useRef } from 'react';
import { clock, today, type TimerBody } from './fields';
import { left, timer, useSession } from './session';
import { Markdown, useGameContext, useResults, when, type PanelProps } from '../../ui/kit';

export default function TimerPanel({ widget }: PanelProps<TimerBody>) {
  const { source } = useGameContext();
  const { rows, readError } = useResults(widget, { readBack: true });
  const session = useSession(widget.id);
  const running = session?.since != null;
  const day = useMemo(() => (rows ? today(rows) : null), [rows]);
  const owner = { widget, source };
  const toggle = useRef(() => {});
  toggle.current = () => (running ? timer.pause(widget.id) : timer.start(owner));

  // Space starts and pauses.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      e.preventDefault();
      toggle.current();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  return (
    <div className="activity">
      <p className="big-number timer-face">{clock(session ? left(session) : widget.minutes * 60_000)}</p>
      <p className="progress">{running ? 'Running' : session ? 'Paused' : `${widget.minutes} minutes`}</p>
      <div className="choices">
        <button className="primary" onClick={() => toggle.current()}>
          {running ? 'Pause' : session ? 'Carry on' : 'Start'} <kbd>Space</kbd>
        </button>
        {session && <button onClick={() => timer.stop(owner)}>Stop</button>}
      </div>
      {widget.detail && <Markdown text={widget.detail} />}
      <p className="muted">It keeps running when this closes, and the session is written when it ends. Closing the page ends it unwritten.</p>
      {day && (
        <div className="sessions">
          <p className="progress">Today: {day.minutes} min</p>
          {day.sessions.length ? (
            <ul className="rows">
              {day.sessions.map((s) => (
                <li key={s.date}>
                  {when(s.date)} · {s.minutes} min{s.finished ? '' : ', stopped'}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No session yet today.</p>
          )}
        </div>
      )}
      {!widget.results && <p className="muted">Sessions aren't kept: this timer names no `results` file.</p>}
      {readError && <p className="error">{readError}</p>}
    </div>
  );
}
