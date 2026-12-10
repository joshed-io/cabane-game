import { daysLeft, target, type ClockBody } from './fields';
import { Markdown, type PanelProps } from '../../ui/kit';
import { sayDate } from '../dates';

export default function ClockPanel({ widget }: PanelProps<ClockBody>) {
  const n = daysLeft(widget) ?? 0;
  const t = target(widget.until);
  const yearly = !/^\d{4}/.test(widget.until.trim());
  const weeks = Math.floor(Math.abs(n) / 7);
  return (
    <>
      <p className="big-number">
        {n === 0 ? 'Today' : Math.abs(n)}
        {n !== 0 && <small> {Math.abs(n) === 1 ? 'day' : 'days'} {n > 0 ? 'to go' : 'ago'}</small>}
      </p>
      <p className="muted">
        {t && t.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
        {yearly && ', and every year on that day'}
        {weeks >= 2 && ` · ${weeks} weeks${Math.abs(n) % 7 ? ` and ${Math.abs(n) % 7} ${Math.abs(n) % 7 === 1 ? 'day' : 'days'}` : ''}`}
        {t && n > 0 && widget.warn !== null && n > widget.warn && ` · needs attention from ${sayDate(new Date(t.getFullYear(), t.getMonth(), t.getDate() - widget.warn), 'day', false)}`}
      </p>
      {widget.detail && <Markdown text={widget.detail} />}
    </>
  );
}
