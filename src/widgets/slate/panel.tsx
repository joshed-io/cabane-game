import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { currentLine, itemOf, newestFirst, sinceDay, type SlateBody } from './fields';
import { MAX_ENTRY, cleanEntry } from '../journal/fields';
import { Markdown, useResults, when, type PanelProps } from '../../ui/kit';

export default function SlatePanel({ widget }: PanelProps<SlateBody>) {
  const { record, flush, saved, rows, readError } = useResults(widget, { readBack: true });
  const [text, setText] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const now = useMemo(() => (rows ? currentLine(rows) : null), [rows]);
  const said = now ? now.result.trim() : '';
  const earlier = useMemo(() => (rows ? newestFirst(rows).slice(now ? 1 : 0, (now ? 1 : 0) + widget.show) : null), [rows, now, widget.show]);
  const line = cleanEntry(text);

  useEffect(() => {
    if (!widget.results) return;
    const t = setTimeout(() => field.current?.focus(), 0);
    return () => clearTimeout(t);
  }, [widget.results]);

  const write = (entry: string) => {
    record(itemOf(widget), entry);
    void flush();
    setText('');
  };
  // Writing what it already says changes nothing, so it isn't written again.
  const canWrite = line !== '' && line !== said;
  const key = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (canWrite) write(line);
    } else if (e.key === 'Escape') {
      // Esc while typing leaves the field; a second Esc closes the panel.
      e.stopPropagation();
      e.currentTarget.blur();
    }
  };

  if (!widget.results) {
    return (
      <>
        {widget.detail && <Markdown text={widget.detail} />}
        {widget.text && <p className="sign-text">{widget.text}</p>}
        <p className="muted">This slate can’t be written on: it names no `results` file to keep its lines in.</p>
      </>
    );
  }

  return (
    <>
      {widget.detail && <Markdown text={widget.detail} />}
      {rows === null ? (
        <p className="muted">Reading the slate…</p>
      ) : said ? (
        <>
          <p className="sign-text">{now!.result}</p>
          <p className="muted">Since {sinceDay(now!.date)}.</p>
        </>
      ) : (
        <p className="muted">{now ? `Wiped clean on ${sinceDay(now.date)}.` : widget.text ? `Nothing written yet. Until then it says “${widget.text}”.` : 'Nothing written yet.'}</p>
      )}
      <label className="entry">
        <span className="prompt">{widget.prompt ?? widget.title ?? 'Write a line'}</span>
        <textarea ref={field} rows={2} maxLength={MAX_ENTRY} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={key} placeholder="Type here" />
      </label>
      <div className="choices">
        <button className="primary" onClick={() => write(line)} disabled={!canWrite}>
          Write <kbd>Enter</kbd>
        </button>
        {said && (
          <button onClick={() => write('')} title="Leaves the slate blank. The line stays in the history below.">
            Wipe it
          </button>
        )}
        <span className="muted">Shift+Enter for a new line. Esc leaves the field.</span>
      </div>
      {saved === 'saving' && <p className="muted">Saving…</p>}
      {saved === 'saved' && <p className="muted">Added to {widget.results}.</p>}
      {saved === 'failed' && <p className="error">The line couldn't be saved to {widget.results}.</p>}
      {readError && <p className="error">{readError}</p>}
      {earlier && earlier.length > 0 && (
        <>
          <h3>Before</h3>
          <ul className="entries">
            {earlier.map((r) => (
              <li key={r.date + r.result}>
                <time>{when(r.date)}</time>
                {r.result.trim() ? <p>{r.result}</p> : <p className="muted">Wiped clean</p>}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
