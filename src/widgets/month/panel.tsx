import { markedDays, shownMonth, type MonthBody } from './fields';
import { Markdown, type PanelProps } from '../../ui/kit';
import { today } from '../dates';

export default function MonthPanel({ widget }: PanelProps<MonthBody>) {
  const first = shownMonth(widget);
  const marked = markedDays(widget);
  const now = today();
  const isNow = now.getFullYear() === first.getFullYear() && now.getMonth() === first.getMonth();
  return (
    <>
      <p className="muted">{first.toLocaleDateString([], { month: 'long', year: 'numeric' })}{isNow && `, today the ${now.getDate()}`}</p>
      {marked.length ? (
        <ul className="checklist">
          {marked.map((m, i) => {
            const date = new Date(first.getFullYear(), first.getMonth(), m.day);
            const past = isNow && m.day < now.getDate();
            return (
              <li key={i} className={past ? 'muted' : undefined}>
                <span className="tick" style={{ color: m.colour }}>■</span>
                <div>
                  <b>{date.toLocaleDateString([], { weekday: 'short', day: 'numeric' })}</b>
                  {isNow && m.day === now.getDate() && ' · today'}
                  {m.text && <> — {m.text}</>}
                  {m.detail && (
                    <small>
                      <Markdown text={m.detail} />
                    </small>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="muted">No days are marked this month.</p>
      )}
      {widget.detail && <Markdown text={widget.detail} />}
    </>
  );
}
