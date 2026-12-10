import { daysTo, dateOf, upcoming, type CalendarBody } from './fields';
import { Markdown, type PanelProps } from '../../ui/kit';

const label = (n: number) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : n > 0 ? `in ${n} days` : `${-n} days ago`);

export default function CalendarPanel({ widget }: PanelProps<CalendarBody>) {
  const { sorted, next } = upcoming(widget.dates);
  return (
    <ul className="rows">
      {sorted.map((d, i) => {
        const n = daysTo(d.date);
        const day = dateOf(d.date)!;
        return (
          <li key={i} className={n < 0 ? 'muted' : undefined} style={{ display: 'grid', gap: 2, padding: '6px 12px' }}>
            <span className="row-title">
              {d === next ? '▸ ' : ''}
              {day.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })} · {d.text}
            </span>
            <span className="row-meta">{label(n)}</span>
            {d.detail && <Markdown text={d.detail} />}
          </li>
        );
      })}
    </ul>
  );
}
