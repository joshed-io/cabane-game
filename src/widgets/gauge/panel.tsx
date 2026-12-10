import type { GaugeBody } from './fields';
import { Markdown, type PanelProps } from '../../ui/kit';

export default function GaugePanel({ widget }: PanelProps<GaugeBody>) {
  const max = widget.max ?? Math.max(widget.value, 1);
  return (
    <>
      <p className="big-number">
        {widget.value}
        {widget.max !== undefined && <small> / {widget.max}</small>}
        {widget.unit && <small> {widget.unit}</small>}
      </p>
      <div className="bar" role="meter" aria-valuenow={widget.value} aria-valuemin={0} aria-valuemax={max}>
        <span style={{ width: `${Math.max(0, Math.min(100, (widget.value / max) * 100))}%` }} />
      </div>
      {widget.detail && <Markdown text={widget.detail} />}
    </>
  );
}
