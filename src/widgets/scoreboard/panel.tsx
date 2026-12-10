import type { ScoreboardBody } from './fields';
import { Markdown, type PanelProps } from '../../ui/kit';

export default function ScoreboardPanel({ widget }: PanelProps<ScoreboardBody>) {
  return (
    <>
      <ul className="checklist">
        {widget.figures.map((f, i) => (
          <li key={i}>
            <div>
              <p className="big-number">
                {f.value}
                {f.unit && <small> {f.unit}</small>}
                {f.label && <small> · {f.label}</small>}
              </p>
              {f.detail && (
                <small>
                  <Markdown text={f.detail} />
                </small>
              )}
            </div>
          </li>
        ))}
      </ul>
      {widget.detail && <Markdown text={widget.detail} />}
    </>
  );
}
