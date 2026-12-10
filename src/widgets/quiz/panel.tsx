import { useCallback, useEffect, useState } from 'react';
import type { QuizBody } from './fields';
import { Markdown, SavedNote, WorkspaceImage, useResults, type PanelProps } from '../../ui/kit';

export default function QuizPanel({ widget }: PanelProps<QuizBody>) {
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [right, setRight] = useState(0);
  const { record, flush, saved } = useResults(widget);
  const q = widget.questions[at];
  const done = !q;

  const pick = useCallback(
    (i: number) => {
      if (!q || picked !== null || i >= q.options.length) return;
      setPicked(i);
      const ok = i === q.answer;
      if (ok) setRight((n) => n + 1);
      record(q.prompt, ok ? 'right' : `wrong: ${q.options[i]}`);
    },
    [q, picked, record],
  );
  const next = useCallback(() => {
    setPicked(null);
    setAt((n) => n + 1);
  }, []);

  useEffect(() => {
    if (done) void flush();
  }, [done, flush]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (done) return;
      const digit = /^Digit([1-9])$/.exec(e.code);
      if (digit && picked === null) pick(Number(digit[1]) - 1);
      else if (picked !== null && (e.code === 'Space' || e.code === 'Enter' || e.code === 'ArrowRight')) {
        e.preventDefault();
        next();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [done, picked, pick, next]);

  if (done) {
    return (
      <div className="activity-end">
        <p className="big-number">
          {right}
          <small> / {widget.questions.length}</small>
        </p>
        <p>right.</p>
        <SavedNote widget={widget} saved={saved} />
      </div>
    );
  }
  return (
    <div className="activity">
      <p className="progress">
        Question {at + 1} of {widget.questions.length}
      </p>
      {q.image && <WorkspaceImage path={q.image} alt="" />}
      <Markdown className="prompt" text={q.prompt} />
      <ol className="options">
        {q.options.map((o, i) => {
          const state = picked === null ? '' : i === q.answer ? 'right' : i === picked ? 'wrong' : 'dim';
          return (
            <li key={i}>
              <button className={state} disabled={picked !== null} onClick={() => pick(i)}>
                <kbd>{i + 1}</kbd> {o}
              </button>
            </li>
          );
        })}
      </ol>
      {picked !== null && (
        <div className="feedback">
          <p className={picked === q.answer ? 'good' : 'bad'}>{picked === q.answer ? 'Right.' : `Not quite: it's "${q.options[q.answer]}".`}</p>
          {q.explain && <Markdown text={q.explain} />}
          <button className="primary" onClick={next}>
            {at + 1 < widget.questions.length ? 'Next' : 'Finish'} <kbd>Space</kbd>
          </button>
        </div>
      )}
    </div>
  );
}
