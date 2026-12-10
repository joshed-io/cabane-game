import { Fragment } from 'react';
import { dated, type TimelineBody } from './fields';
import { Markdown, type PanelProps } from '../../ui/kit';
import { sayDate, today } from '../dates';

export default function TimelinePanel({ widget }: PanelProps<TimelineBody>) {
  const events = dated(widget);
  const now = today().getTime();
  // Today goes before the first event still to come, when there's one on each side.
  const next = events.findIndex((e) => e.at.getTime() >= now);
  return (
    <>
      <ul className="checklist">
        {events.map((e, i) => (
          <Fragment key={i}>
            {i === next && i > 0 && (
              <li className="error">
                <span className="tick">▸</span>
                <b>Today</b>
              </li>
            )}
            <li className={e.at.getTime() < now ? 'muted' : undefined}>
              <span className="tick">{e.at.getTime() < now ? '●' : '○'}</span>
              <div>
                <b>{sayDate(e.at, e.precision)}</b>
                {e.text && <> — {e.text}</>}
                {e.detail && (
                  <small>
                    <Markdown text={e.detail} />
                  </small>
                )}
              </div>
            </li>
          </Fragment>
        ))}
      </ul>
      {widget.detail && <Markdown text={widget.detail} />}
    </>
  );
}
