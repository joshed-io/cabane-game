import { useEffect, useMemo, useRef, useState } from 'react';
import { TICKED, UNTICKED, tickedIds, type CheckItem, type ChecklistBody } from './fields';
import { setTick } from '../change';
import { canUntick, fromLabel, tickCloses, ticksCalls, ticksOf } from '../from';
import { CabaneLink, Markdown, cabaneLink, useChange, useFresh, useGameContext, useResults, useVisitRows, type PanelProps } from '../../ui/kit';

export default function ChecklistPanel({ widget }: PanelProps<ChecklistBody>) {
  const { source } = useGameContext();
  const from = widget.from;
  // Logged lines: the record itself without `from`, a history beside the file with it.
  const { record, flush, saved, rows, readError } = useResults(widget, { readBack: !from });
  // With `from`, the items are read again as the panel opens; until then, they are as the cabin loaded them.
  const fresh = useFresh(
    () => (from ? ticksCalls(from) : []),
    (r) => ticksOf(from!, r),
    [JSON.stringify(from ?? null)],
  );
  const mine = useVisitRows(widget, source);
  const { change, failed } = useChange(widget);
  const items = from ? (fresh.value?.items ?? widget.items) : widget.items;
  const problem = from ? (fresh.value ? fresh.value.problem : widget.problem) : undefined;
  const ticked = useMemo(() => (from ? tickedIds({ items, from }, mine) : rows ? tickedIds(widget, rows) : null), [from, items, mine, widget, rows]);
  /** A task about to be closed: a tick there is bigger than a tick on paper, so it's asked first. */
  const [asking, setAsking] = useState<CheckItem | null>(null);

  const tick = (item: CheckItem, on: boolean) => {
    if (from) void change(item.id, on ? TICKED : UNTICKED, (s) => setTick(s, from, item.id, on), on ? UNTICKED : TICKED);
    if (!from || widget.results) {
      record(item.id, on ? TICKED : UNTICKED);
      // Each tick is written at once, so another device sees it at its next look.
      void flush();
    }
  };
  const toggle = useRef<(item: CheckItem) => void>(() => {});
  toggle.current = (item) => {
    if (!ticked) return;
    const on = ticked.has(item.id);
    if (from && on && !canUntick(from)) return;
    if (from && !on && tickCloses(from)) return setAsking(item);
    tick(item, !on);
  };
  const confirm = useRef<() => void>(() => {});
  confirm.current = () => {
    if (asking) tick(asking, true);
    setAsking(null);
  };

  // 1 to 9 tick the first nine items; Enter answers the question about a task.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'NumpadEnter') return confirm.current();
      const digit = /^Digit([1-9])$/.exec(e.code);
      const item = digit && items[Number(digit[1]) - 1];
      if (item) toggle.current(item);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [items]);

  const done = ticked ? items.filter((i) => ticked.has(i.id)).length : 0;
  const oneWay = !!from && !canUntick(from);
  return (
    <>
      {widget.detail && <Markdown text={widget.detail} />}
      <p className="progress">{ticked ? `${done} of ${items.length} done${!from && widget.resets === 'daily' ? ' today' : ''}` : 'Reading the ticks…'}</p>
      <ul className="checklist">
        {items.map((item, i) => {
          const on = ticked?.has(item.id) ?? false;
          return (
            <li key={item.id} className={on ? 'done' : ''}>
              <button className="tick-box" role="checkbox" aria-checked={on} aria-label={item.text} disabled={!ticked || (on && oneWay)} onClick={() => toggle.current(item)}>
                {on ? '✓' : ''}
              </button>
              <span>
                {i < 9 && <kbd>{i + 1}</kbd>} {item.text}
                {item.detail && <small>{item.detail}</small>}
                {asking?.id === item.id && (
                  <span className="choices">
                    <button className="primary" onClick={() => confirm.current()}>
                      Close {item.id} <kbd>Enter</kbd>
                    </button>
                    <button onClick={() => setAsking(null)}>Not yet</button>
                    <small>This closes the task in Cabane as done.</small>
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {from && !items.length && <p className="muted">{problem ?? 'Nothing to tick here.'}</p>}
      {from && items.length > 0 && (
        <p className="muted">
          {from.kind === 'file' ? `Each tick is written in ${fromLabel(from)}.` : `These are ${fromLabel(from)}. A tick closes the task.`}{' '}
          {from.kind === 'file' && <CabaneLink to={cabaneLink(source, { file: from.file })}>Open the file</CabaneLink>}
        </p>
      )}
      {!from && !widget.results && <p className="muted">These ticks last until the page closes: the checklist names no `results` file to keep them in.</p>}
      {fresh.error && <p className="error">{fresh.error}</p>}
      {failed && <p className="error">That tick wasn't kept: {failed}</p>}
      {readError && <p className="error">{readError}</p>}
      {saved === 'failed' && <p className="error">A tick couldn't be saved to {widget.results}.</p>}
    </>
  );
}
