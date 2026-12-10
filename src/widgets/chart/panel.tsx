import type { ChartBody } from './fields';
import { Markdown, type PanelProps } from '../../ui/kit';

export default function ChartPanel({ widget }: PanelProps<ChartBody>) {
  const { values, goal, labels, unit } = widget;
  const W = 640;
  const H = 260;
  const box = { x: 46, y: 14, w: W - 60, h: H - 46 };
  const lo = Math.min(...values, goal ?? Infinity);
  const hi = Math.max(...values, goal ?? -Infinity);
  const pad = (hi - lo || 1) * 0.12;
  const px = (i: number) => (widget.draw === 'bars' ? box.x + (box.w / values.length) * (i + 0.5) : box.x + (i / (values.length - 1)) * box.w);
  const py = (v: number) => box.y + box.h - ((v - (lo - pad)) / (hi - lo + 2 * pad)) * box.h;
  const last = values[values.length - 1]!;
  const first = values[0]!;
  const delta = last - first;
  const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
  // A label under every point when there are few; otherwise the first, the middle and the last.
  const shown = values.length <= 8 ? values.map((_, i) => i) : [0, Math.floor((values.length - 1) / 2), values.length - 1];
  return (
    <>
      <p className="big-number">
        {fmt(last)}
        {unit && <small> {unit}</small>}
        <small className="delta">
          {' '}
          {delta > 0 ? '▲' : delta < 0 ? '▼' : '■'} {fmt(Math.abs(delta))} since {labels?.[0] || 'the start'}
        </small>
      </p>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${widget.label}: ${values.map(fmt).join(', ')}`}>
        {[lo, (lo + hi) / 2, hi].map((v, i) => (
          <g key={i}>
            <line x1={box.x} x2={box.x + box.w} y1={py(v)} y2={py(v)} className="rule" />
            <text x={box.x - 8} y={py(v) + 4} textAnchor="end">
              {fmt(v)}
            </text>
          </g>
        ))}
        {goal !== undefined && (
          <>
            <line x1={box.x} x2={box.x + box.w} y1={py(goal)} y2={py(goal)} className="goal" />
            <text x={box.x + box.w} y={py(goal) - 6} textAnchor="end" className="goal-text">
              goal {fmt(goal)}
            </text>
          </>
        )}
        {widget.draw === 'bars' ? (
          values.map((v, i) => {
            const bw = Math.min(40, (box.w / values.length) * 0.66);
            return <rect key={i} x={px(i) - bw / 2} y={py(v)} width={bw} height={Math.max(0, box.y + box.h - py(v))} className={i === values.length - 1 ? 'bar last' : 'bar'} />;
          })
        ) : (
          <>
            <polyline points={values.map((v, i) => `${px(i)},${py(v)}`).join(' ')} className="line" />
            {values.map((v, i) => (
              <circle key={i} cx={px(i)} cy={py(v)} r={i === values.length - 1 ? 5 : 2.5} className={i === values.length - 1 ? 'dot last' : 'dot'} />
            ))}
          </>
        )}
        <line x1={box.x} x2={box.x + box.w} y1={box.y + box.h} y2={box.y + box.h} className="axis" />
        {labels &&
          shown.map((i) => (
            <text key={i} x={px(i)} y={H - 10} textAnchor={i === 0 && widget.draw !== 'bars' ? 'start' : i === values.length - 1 && widget.draw !== 'bars' ? 'end' : 'middle'}>
              {labels[i]}
            </text>
          ))}
      </svg>
      {widget.detail && <Markdown text={widget.detail} />}
    </>
  );
}
