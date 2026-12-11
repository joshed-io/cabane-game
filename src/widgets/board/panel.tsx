import { useEffect, useRef, useState } from 'react';
import { DONE, NOT_DONE, dueSoon, pinDone, pinItem, pinKey, type BoardBody, type Pin } from './fields';
import { setTick } from '../change';
import { canUntick, fromLabel, tickCloses } from '../from';
import { CabaneLink, Markdown, WorkspaceImage, cabaneLink, useChange, useGameContext, useResults, useVisitRows, type PanelProps } from '../../ui/kit';

const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

function dueText(due: string): string {
  const d = new Date(due);
  const days = Math.round((midnight(d) - midnight(new Date())) / 86_400_000);
  if (days < -1) return `${-days} days late`;
  if (days === -1) return 'due yesterday';
  if (days === 0) return 'due today';
  if (days === 1) return 'due tomorrow';
  if (days < 14) return `due in ${days} days`;
  return `due ${d.toLocaleDateString([], { day: 'numeric', month: 'short' })}`;
}

export default function BoardPanel({ widget }: PanelProps<BoardBody>) {
  const { source } = useGameContext();
  const { record, saved } = useResults(widget);
  const { change, failed } = useChange(widget);
  // What was ticked in this visit, here or on the wall: a board that's closed and opened again remembers.
  const mine = useVisitRows(widget, source);
  /** A pin whose tick would close a task: asked first. */
  const [asking, setAsking] = useState<number | null>(null);

  const tick = (pin: Pin, done: boolean) => {
    const from = pin.from;
    // A pin that points at the real thing changes it there. One that doesn't is noted in the board's results.
    if (from) void change(pinKey(pin), done ? DONE : NOT_DONE, (s) => setTick(s, from, pinItem(pin), done), done ? NOT_DONE : DONE);
    else record(pin.text, done ? DONE : NOT_DONE);
  };
  const toggle = (pin: Pin, i: number) => {
    const done = pinDone(pin, mine);
    if (pin.from && !done && tickCloses(pin.from)) return setAsking(i);
    tick(pin, !done);
  };
  const confirm = useRef<() => void>(() => {});
  confirm.current = () => {
    const pin = asking === null ? undefined : widget.pins[asking];
    if (pin) tick(pin, true);
    setAsking(null);
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'NumpadEnter') confirm.current();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  if (!widget.pins.length) return <p className="muted">Nothing is pinned here.</p>;
  const loose = widget.pins.some((p) => p.kind === 'todo' && !p.from);
  const ticked = mine.some((r) => widget.pins.some((p) => !p.from && p.text === r.item));
  return (
    <>
      <ul className="pins">
        {widget.pins.map((pin, i) => {
          const done = pin.kind === 'todo' && pinDone(pin, mine);
          const hot = !done && (pin.urgent || dueSoon(pin));
          // A todo the level marked done stays done; a closed task is opened again in Cabane, not here.
          const fixed = pin.from ? !!pin.problem || (done && !canUntick(pin.from)) : pin.done === true;
          return (
            <li key={i} className={`pin ${pin.colour} ${pin.kind}${done ? ' done' : ''}${hot ? ' hot' : ''}`}>
              {pin.kind === 'photo' && pin.image && <WorkspaceImage path={pin.image} alt={pin.text} />}
              <div className="pin-head">
                {pin.kind === 'todo' && (
                  <button className="tick-box" role="checkbox" aria-checked={done} aria-label={done ? 'Done' : 'Mark as done'} disabled={fixed} onClick={() => toggle(pin, i)}>
                    {done ? '✓' : ''}
                  </button>
                )}
                {pin.text && <span className="pin-text">{pin.text}</span>}
              </div>
              {asking === i && pin.from?.kind === 'task' && (
                <div className="choices">
                  <button className="primary" onClick={() => confirm.current()}>
                    Close {pin.from.task} <kbd>Enter</kbd>
                  </button>
                  <button onClick={() => setAsking(null)}>Not yet</button>
                  <span className="muted">This closes the task in Cabane as done.</span>
                </div>
              )}
              {(pin.due || pin.urgent) && (
                <span className="pin-due">
                  {pin.urgent && 'Don’t miss'}
                  {pin.urgent && pin.due && ' · '}
                  {pin.due && dueText(pin.due)}
                </span>
              )}
              {pin.detail && <Markdown text={pin.detail} />}
              {pin.from && <span className="muted">{pin.problem ?? (pin.from.kind === 'task' ? `Its tick is ${fromLabel(pin.from)}: done when it's closed.` : `Its tick is a line in ${fromLabel(pin.from)}.`)}</span>}
              {pin.conversation && <CabaneLink to={cabaneLink(source, { conversation: pin.conversation })}>Open the conversation</CabaneLink>}
              {pin.file && <CabaneLink to={cabaneLink(source, { file: pin.file })}>Open the file</CabaneLink>}
              {!pin.file && pin.from?.kind === 'file' && <CabaneLink to={cabaneLink(source, { file: pin.from.file })}>Open the file</CabaneLink>}
            </li>
          );
        })}
      </ul>
      {loose && !widget.results && <p className="muted">Ticks on a todo that points at nothing last for this visit: the board names no `results` file to keep them in.</p>}
      {loose && widget.results && saved === 'idle' && ticked && <p className="muted">What you ticked is written to {widget.results} when you close the board.</p>}
      {failed && <p className="error">That tick wasn't kept: {failed}</p>}
      {saved === 'failed' && <p className="error">The ticks couldn't be saved to {widget.results}.</p>}
    </>
  );
}
