import { fmt, ofGoal, share, type ProgressBody } from './fields';
import { Markdown, type PanelProps } from '../../ui/kit';

export default function ProgressPanel({ widget }: PanelProps<ProgressBody>) {
  const t = share(widget);
  const left = widget.goal - widget.value;
  return (
    <>
      <p className="big-number">
        {ofGoal(widget)}
        <small> · {Math.round(t * 100)}%</small>
      </p>
      <div className="bar" role="meter" aria-valuenow={widget.value} aria-valuemin={0} aria-valuemax={widget.goal}>
        <span style={{ width: `${Math.min(100, t * 100)}%`, background: widget.colour }} />
      </div>
      <p className="muted">{left > 0 ? `${fmt(left)}${widget.unit ? ` ${widget.unit}` : ''} to go.` : left === 0 ? 'Reached.' : `Reached, and ${fmt(-left)}${widget.unit ? ` ${widget.unit}` : ''} past it.`}</p>
      {widget.detail && <Markdown text={widget.detail} />}
    </>
  );
}
