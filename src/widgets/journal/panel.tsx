import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { MAX_ENTRY, cleanEntry, itemOf, lastEntries, lineRows, toMinute, type JournalBody } from './fields';
import { addLine } from '../change';
import { linesCalls, linesOf } from '../from';
import { CabaneLink, Markdown, cabaneLink, mergeRows, useChange, useFresh, useGameContext, useResults, useVisitRows, when, type PanelProps } from '../../ui/kit';

export default function JournalPanel({ widget }: PanelProps<JournalBody>) {
  const { source } = useGameContext();
  const from = widget.from;
  // Without `from`, entries are lines of a results file, read back from it.
  const log = useResults(widget, { readBack: !from });
  // With it, they are lines of the file itself: read again as the panel opens, with what this visit wrote.
  const fresh = useFresh(
    () => (from ? linesCalls(from) : []),
    (r) => linesOf(from!, r),
    [JSON.stringify(from ?? null)],
  );
  const mine = useVisitRows(widget, source);
  const { change, saving, failed } = useChange(widget);
  const rows = useMemo(() => (from ? mergeRows(fresh.value ? lineRows(fresh.value.lines, widget) : (widget.rows ?? []), mine) : log.rows), [from, fresh.value, widget, mine, log.rows]);
  const { saved, readError } = log;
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
    if (from) {
      // Stamped to the minute, as the file will say it, so the line read back is this one and not a second one.
      const at = toMinute();
      void change(itemOf(widget), entry, (s) => addLine(s, from, entry, { title: widget.title ?? widget.label, at }), undefined, at);
    } else {
      log.record(itemOf(widget), entry);
      void log.flush();
    }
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
      {(saved === 'saving' || saving) && <p className="muted">Saving…</p>}
      {saved === 'saved' && <p className="muted">Added to {widget.results}.</p>}
      {saved === 'failed' && <p className="error">The entry couldn't be saved to {widget.results}.</p>}
      {failed && <p className="error">The entry couldn't be added to {from?.kind === 'file' ? from.file : 'its file'}: {failed}</p>}
      {from?.kind === 'file' && (
        <p className="muted">
          Entries are lines in {from.file}. <CabaneLink to={cabaneLink(source, { file: from.file })}>Open the file</CabaneLink>
        </p>
      )}
      {(fresh.value?.problem ?? fresh.error) && <p className="error">{fresh.value?.problem ?? fresh.error}</p>}
      {!from && !widget.results && <p className="muted">Entries last until the page closes: this journal names neither a `from` file nor a `results` file to keep them in.</p>}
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
