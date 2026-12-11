import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { readText } from '../../source/api';
import { shiftMonth, weeksOf, type DiaryBody } from './fields';
import { addToPage } from '../change';
import { dayKey, monthCalls, monthDays, pagePath, pageText } from '../from';
import { CabaneLink, Loading, Markdown, cabaneLink, useAsync, useChange, useFresh, useGameContext, useVisitRows, type PanelProps } from '../../ui/kit';

const MAX_PAGE = 20_000;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const long = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const monthName = (month: string) => new Date(`${month}-01T12:00:00`).toLocaleDateString([], { month: 'long', year: 'numeric' });

export default function DiaryPanel({ widget }: PanelProps<DiaryBody>) {
  const { source } = useGameContext();
  const { from } = widget;
  const today = dayKey();
  const [day, setDay] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [text, setText] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const mine = useVisitRows(widget, source);
  const { change, saving, failed } = useChange(widget);
  // Which days of the month shown have a page: one listing of the folder they are in.
  const listed = useFresh(
    () => monthCalls(from, month),
    (r) => monthDays(from, month, r),
    [from.folder, from.pattern, month],
  );
  const written = new Set(mine.map((r) => r.item));
  const has = (d: string) => (listed.value?.has(d) ?? false) || written.has(d);
  // The page of the day picked, read whole. What this visit added to it is shown under it until it's read again.
  const [turn, setTurn] = useState(0);
  const page = useAsync(async () => {
    const started = new Date().toISOString();
    return { text: await readText(source, pagePath(from, day)), at: started };
  }, [source, from.folder, from.pattern, day, turn]);
  const added = page.status === 'ready' ? mine.filter((r) => r.item === day && r.date > page.value.at) : [];

  useEffect(() => {
    if (!widget.write) return;
    const t = setTimeout(() => field.current?.focus(), 0);
    return () => clearTimeout(t);
  }, [widget.write]);

  const pick = (d: string) => {
    setDay(d);
    setMonth(d.slice(0, 7));
  };
  const keep = () => {
    const entry = text.replace(/\r\n?/g, '\n').trim().slice(0, MAX_PAGE);
    if (!entry || !widget.write) return;
    setText('');
    void change(today, entry, (s) => addToPage(s, from, today, entry, widget.starts)).then((ok) => {
      // The page is read again once it's written, so what shows is what the file holds.
      if (ok) setTurn((n) => n + 1);
      else setText((now) => (now ? now : entry));
    });
  };
  const key = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) {
      e.preventDefault();
      keep();
    } else if (e.key === 'Escape') {
      // Esc while typing leaves the field; a second Esc closes the panel.
      e.stopPropagation();
      e.currentTarget.blur();
    }
  };

  const path = pagePath(from, day);
  return (
    <>
      {widget.detail && <Markdown text={widget.detail} />}
      <div className="diary-month">
        <div className="diary-nav">
          <button onClick={() => setMonth(shiftMonth(month, -1))} aria-label="The month before">
            ←
          </button>
          <b>{monthName(month)}</b>
          <button onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= today.slice(0, 7)} aria-label="The month after">
            →
          </button>
          {day !== today && <button onClick={() => pick(today)}>Today</button>}
        </div>
        <table>
          <thead>
            <tr>
              {WEEKDAYS.map((d) => (
                <th key={d}>{d}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeksOf(month).map((week, i) => (
              <tr key={i}>
                {week.map((d, j) => (
                  <td key={j}>
                    {d && (
                      <button className={`${has(d) ? 'has' : ''}${d === today ? ' today' : ''}${d === day ? ' picked' : ''}`} disabled={d > today || (!has(d) && d !== today)} onClick={() => pick(d)} aria-label={`${long(d)}${has(d) ? ', has a page' : ''}`}>
                        {Number(d.slice(8))}
                      </button>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {listed.error && <p className="error">{listed.error}</p>}
      </div>
      <h3>{day === today ? `Today, ${long(day)}` : long(day)}</h3>
      <Loading state={page}>
        {({ text: content }) =>
          content === null && !added.length ? (
            <p className="muted">{day === today ? 'Nothing written yet today.' : 'No page for this day.'}</p>
          ) : (
            <div className="diary-page">
              {content !== null && <Markdown text={pageText(content)} />}
              {added.map((r) => (
                <Markdown key={r.date} text={r.result} />
              ))}
            </div>
          )
        }
      </Loading>
      {day === today && widget.write && (
        <>
          <label className="entry">
            <span className="prompt">{widget.prompt ?? 'Add to today’s page'}</span>
            <textarea ref={field} rows={5} maxLength={MAX_PAGE} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={key} placeholder="Type, or dictate, here" />
          </label>
          <div className="choices">
            <button className="primary" onClick={keep} disabled={!text.trim()}>
              Add to the page <kbd>Ctrl</kbd>+<kbd>Enter</kbd>
            </button>
            <span className="muted">Enter is a new line. Esc leaves the field.</span>
          </div>
        </>
      )}
      {saving && <p className="muted">Saving…</p>}
      {failed && <p className="error">That wasn't added to the page: {failed}</p>}
      <p className="muted">
        {day === today && widget.write ? `What you add goes to the end of ${path}; nothing already there is changed.` : path} <CabaneLink to={cabaneLink(source, { file: path })}>Open the file</CabaneLink>
      </p>
    </>
  );
}
