import { useEffect, useState } from 'react';
import { readText } from '../../source/api';
import { chapters, type BookBody } from './fields';
import { CabaneLink, Loading, Markdown, cabaneLink, useAsync, useGameContext, type PanelProps } from '../../ui/kit';

export default function BookPanel({ widget }: PanelProps<BookBody>) {
  const { source } = useGameContext();
  const state = useAsync(() => readText(source, widget.file), [widget.file]);
  const book = state.status === 'ready' && state.value !== null ? chapters(state.value) : null;
  const [at, setAt] = useState<number | null>(null);
  const n = book?.chapters.length ?? 0;

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (at === null) return;
      if (e.code === 'ArrowRight') setAt((i) => Math.min(n - 1, (i ?? 0) + 1));
      else if (e.code === 'ArrowLeft') setAt((i) => Math.max(0, (i ?? 0) - 1));
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [at, n]);

  const link = <CabaneLink to={cabaneLink(source, { file: widget.file })}>Open the file in Cabane</CabaneLink>;
  if (!book) return <Loading state={state} empty="There is nothing at that path.">{() => null}</Loading>;

  const chapter = at === null ? null : book.chapters[at];
  if (chapter) {
    return (
      <>
        <button className="back" onClick={() => setAt(null)}>
          ← Contents
        </button>
        <p className="progress">
          Chapter {at! + 1} of {n}
        </p>
        <h3>{chapter.title}</h3>
        <Markdown text={chapter.text || '*This chapter is only its heading.*'} />
        <div className="choices">
          <button disabled={at === 0} onClick={() => setAt(at! - 1)}>
            <kbd>←</kbd> Previous
          </button>
          <button disabled={at === n - 1} onClick={() => setAt(at! + 1)}>
            Next <kbd>→</kbd>
          </button>
        </div>
        {link}
      </>
    );
  }
  return (
    <>
      {book.title && !widget.title && <h3>{book.title}</h3>}
      <p className="muted">
        {n} chapter{n === 1 ? '' : 's'}. Arrows turn the pages once a chapter is open.
      </p>
      <ol className="rows">
        {book.chapters.map((c, i) => (
          <li key={i}>
            <button onClick={() => setAt(i)}>
              <span className="row-title">{c.title}</span>
            </button>
          </li>
        ))}
      </ol>
      {link}
    </>
  );
}
