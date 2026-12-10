import { useEffect, useMemo, useRef } from 'react';
import { pickOf, type ChoiceBody } from './fields';
import { dayOf } from '../kit';
import { Markdown, useResults, when, type PanelProps } from '../../ui/kit';

export default function ChoicePanel({ widget }: PanelProps<ChoiceBody>) {
  const { record, flush, saved, rows, readError } = useResults(widget, { readBack: true });
  const picked = useMemo(() => (rows ? pickOf(widget, rows) : null), [widget, rows]);
  const pick = useRef<(option: string) => void>(() => {});
  pick.current = (option) => {
    if (!rows || picked?.option === option) return;
    record(widget.question, option);
    void flush();
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const digit = /^Digit([1-5])$/.exec(e.code);
      const option = digit && widget.options[Number(digit[1]) - 1];
      if (option) pick.current(option);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [widget.options]);

  return (
    <div className="activity">
      <p className="prompt">{widget.question}</p>
      {widget.detail && <Markdown text={widget.detail} />}
      <ol className="options">
        {widget.options.map((o, i) => (
          <li key={o}>
            <button className={picked ? (picked.option === o ? 'right' : 'dim') : ''} disabled={!rows} onClick={() => pick.current(o)} aria-pressed={picked?.option === o}>
              <kbd>{i + 1}</kbd> {o}
            </button>
          </li>
        ))}
      </ol>
      {!rows && <p className="muted">Reading the last pick…</p>}
      {picked && (
        <p className="muted">
          Picked “{picked.option}” {dayOf(picked.date) === dayOf(Date.now()) ? 'today at' : 'on'} {when(picked.date)}.{widget.options.length > 1 ? ' Pick another to change it.' : ''}
        </p>
      )}
      {picked && !widget.options.includes(picked.option) && <p className="muted">That answer is no longer one of the options.</p>}
      {!widget.results && <p className="muted">The pick lasts until the page closes: this choice names no `results` file to keep it in.</p>}
      {readError && <p className="error">{readError}</p>}
      {saved === 'failed' && <p className="error">The pick couldn't be saved to {widget.results}.</p>}
    </div>
  );
}
