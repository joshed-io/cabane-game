import { useEffect, useMemo, useRef } from 'react';
import { TICKED, UNTICKED, tickedIds, type CheckItem, type ChecklistBody } from './fields';
import { Markdown, useResults, type PanelProps } from '../../ui/kit';

export default function ChecklistPanel({ widget }: PanelProps<ChecklistBody>) {
  const { record, flush, saved, rows, readError } = useResults(widget, { readBack: true });
  const ticked = useMemo(() => (rows ? tickedIds(widget, rows) : null), [widget, rows]);
  const toggle = useRef<(item: CheckItem) => void>(() => {});
  toggle.current = (item) => {
    if (!ticked) return;
    record(item.id, ticked.has(item.id) ? UNTICKED : TICKED);
    // Each tick is written at once, so another device sees it at its next look.
    void flush();
  };

  // 1 to 9 tick the first nine items.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const digit = /^Digit([1-9])$/.exec(e.code);
      const item = digit && widget.items[Number(digit[1]) - 1];
      if (item) toggle.current(item);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [widget.items]);

  const done = ticked ? widget.items.filter((i) => ticked.has(i.id)).length : 0;
  return (
    <>
      {widget.detail && <Markdown text={widget.detail} />}
      <p className="progress">
        {ticked ? `${done} of ${widget.items.length} done${widget.resets === 'daily' ? ' today' : ''}` : 'Reading the ticks…'}
      </p>
      <ul className="checklist">
        {widget.items.map((item, i) => {
          const on = ticked?.has(item.id) ?? false;
          return (
            <li key={item.id} className={on ? 'done' : ''}>
              <button className="tick-box" role="checkbox" aria-checked={on} aria-label={item.text} disabled={!ticked} onClick={() => toggle.current(item)}>
                {on ? '✓' : ''}
              </button>
              <span>
                {i < 9 && <kbd>{i + 1}</kbd>} {item.text}
                {item.detail && <small>{item.detail}</small>}
              </span>
            </li>
          );
        })}
      </ul>
      {!widget.results && <p className="muted">These ticks last until the page closes: the checklist names no `results` file to keep them in.</p>}
      {readError && <p className="error">{readError}</p>}
      {saved === 'failed' && <p className="error">A tick couldn't be saved to {widget.results}.</p>}
    </>
  );
}
