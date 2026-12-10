import { useState } from 'react';
import { dueSoon, type BoardBody, type Pin } from './fields';
import { CabaneLink, Markdown, WorkspaceImage, cabaneLink, useGameContext, useResults, type PanelProps } from '../../ui/kit';

/** Todos ticked in this visit, by board: a board that's closed and opened again remembers. */
const ticked = new Map<string, Set<string>>();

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
  const [mine, setMine] = useState(() => new Set(ticked.get(widget.id)));
  const toggle = (pin: Pin) => {
    const next = new Set(mine);
    if (next.has(pin.text)) next.delete(pin.text);
    else next.add(pin.text);
    record(pin.text, next.has(pin.text) ? 'done' : 'not done');
    ticked.set(widget.id, next);
    setMine(next);
  };
  if (!widget.pins.length) return <p className="muted">Nothing is pinned here.</p>;
  const todos = widget.pins.some((p) => p.kind === 'todo');
  return (
    <>
      <ul className="pins">
        {widget.pins.map((pin, i) => {
          const done = pin.done || mine.has(pin.text);
          const hot = !done && (pin.urgent || dueSoon(pin));
          return (
            <li key={i} className={`pin ${pin.colour} ${pin.kind}${done ? ' done' : ''}${hot ? ' hot' : ''}`}>
              {pin.kind === 'photo' && pin.image && <WorkspaceImage path={pin.image} alt={pin.text} />}
              <div className="pin-head">
                {pin.kind === 'todo' && (
                  <button className="tick-box" role="checkbox" aria-checked={done} aria-label={done ? 'Done' : 'Mark as done'} disabled={pin.done} onClick={() => toggle(pin)}>
                    {done ? '✓' : ''}
                  </button>
                )}
                {pin.text && <span className="pin-text">{pin.text}</span>}
              </div>
              {(pin.due || pin.urgent) && (
                <span className="pin-due">
                  {pin.urgent && 'Don’t miss'}
                  {pin.urgent && pin.due && ' · '}
                  {pin.due && dueText(pin.due)}
                </span>
              )}
              {pin.detail && <Markdown text={pin.detail} />}
              {pin.conversation && <CabaneLink to={cabaneLink(source, { conversation: pin.conversation })}>Open the conversation</CabaneLink>}
              {pin.file && <CabaneLink to={cabaneLink(source, { file: pin.file })}>Open the file</CabaneLink>}
            </li>
          );
        })}
      </ul>
      {todos && !widget.results && <p className="muted">Ticks here last for this visit: the board names no `results` file to keep them in.</p>}
      {todos && widget.results && saved === 'idle' && mine.size > 0 && <p className="muted">What you ticked is written to {widget.results} when you close the board.</p>}
      {saved === 'failed' && <p className="error">The ticks couldn't be saved to {widget.results}.</p>}
    </>
  );
}
