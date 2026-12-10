import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { MAX_ENTRY, cleanEntry, lastEntries, type JournalBody } from './fields';
import { Markdown, useResults, when, type PanelProps } from '../../ui/kit';

export default function JournalPanel({ widget }: PanelProps<JournalBody>) {
  const { record, flush, saved, rows, readError } = useResults(widget, { readBack: true });
  const [text, setText] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const entries = useMemo(() => (rows ? lastEntries(rows, widget.show) : null), [rows, widget.show]);

  // The field takes the keys as soon as the panel opens. The game focuses the panel first, so this waits a tick.
  useEffect(() => {
    const t = setTimeout(() => field.current?.focus(), 0);
    return () => clearTimeout(t);
  }, []);

  const keep = () => {
    const entry = cleanEntry(text);
    if (!entry) return;
    record(widget.prompt ?? 'entry', entry);
    void flush();
    setText('');
  };
  const key = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      keep();
    } else if (e.key === 'Escape') {
      // Esc while typing leaves the field; a second Esc closes the panel. (E is a letter here: the game doesn't close on it.)
      e.stopPropagation();
      e.currentTarget.blur();
    }
  };

  return (
    <>
      {widget.detail && <Markdown text={widget.detail} />}
      <label className="entry">
        <span className="prompt">{widget.prompt ?? 'Write a line'}</span>
        <textarea ref={field} rows={3} maxLength={MAX_ENTRY} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={key} placeholder="Type here" />
      </label>
      <div className="choices">
        <button className="primary" onClick={keep} disabled={!cleanEntry(text)}>
          Keep it <kbd>Enter</kbd>
        </button>
        <span className="muted">Shift+Enter for a new line. Esc leaves the field.</span>
      </div>
      {saved === 'saving' && <p className="muted">Saving…</p>}
      {saved === 'saved' && <p className="muted">Added to {widget.results}.</p>}
      {saved === 'failed' && <p className="error">The entry couldn't be saved to {widget.results}.</p>}
      {!widget.results && <p className="muted">Entries last until the page closes: this journal names no `results` file to keep them in.</p>}
      {readError && <p className="error">{readError}</p>}
      {entries === null ? (
        <p className="muted">Reading the last entries…</p>
      ) : entries.length ? (
        <ul className="entries">
          {entries.map((r) => (
            <li key={r.date + r.result}>
              <time>{when(r.date)}</time>
              <p>{r.result}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">Nothing written yet.</p>
      )}
    </>
  );
}
