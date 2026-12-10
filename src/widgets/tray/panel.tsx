import { useEffect, useState } from 'react';
import { readText } from '../../source/api';
import { LATER, waitingAfter, type Paper, type TrayBody } from './fields';
import { CabaneLink, Loading, Markdown, SavedNote, cabaneLink, useAsync, useGameContext, useResults, useVisitRows, type PanelProps } from '../../ui/kit';

function PaperFile({ file }: { file: string }) {
  const { source } = useGameContext();
  const state = useAsync(() => readText(source, file), [file]);
  return (
    <>
      <Loading state={state} empty="There is nothing at that path.">
        {(text) => (/\.(md|markdown|txt)$/i.test(file) ? <Markdown text={text ?? ''} /> : <pre>{text}</pre>)}
      </Loading>
      <CabaneLink to={cabaneLink(source, { file })}>Open the file in Cabane</CabaneLink>
    </>
  );
}

export default function TrayPanel({ widget }: PanelProps<TrayBody>) {
  const { source } = useGameContext();
  const { record, saved } = useResults(widget);
  // The papers waiting when the panel opens, this visit's marks counted; they stay listed while it's open, with their mark.
  const mine = useVisitRows(widget, source);
  const [papers] = useState(() => waitingAfter(widget, mine));
  const [marked, setMarked] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<Paper | null>(null);
  const [reading, setReading] = useState(false);

  const mark = (paper: Paper, m: string) => {
    record(paper.id, m);
    setMarked((s) => ({ ...s, [paper.id]: m }));
    // On to the next paper with no mark yet, or back to the list.
    const next = papers.find((x) => x.id !== paper.id && !marked[x.id]);
    setReading(false);
    setOpen(next ?? null);
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!open) return;
      const i = Number(e.code.replace(/^Digit/, '')) - 1;
      if (e.code.startsWith('Digit') && widget.marks[i]) mark(open, widget.marks[i]!);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  if (open) {
    return (
      <>
        <button className="back" onClick={() => setOpen(null)}>
          ← The tray
        </button>
        <h3>{open.title}</h3>
        {open.detail && <Markdown text={open.detail} />}
        {open.file && (reading ? <PaperFile file={open.file} /> : <button onClick={() => setReading(true)}>Read {open.file}</button>)}
        <div className="choices">
          {widget.marks.map((m, i) => (
            <button key={m} onClick={() => mark(open, m)}>
              <kbd>{i + 1}</kbd> {m}
            </button>
          ))}
        </div>
        {!widget.results && <p className="muted">The marks aren’t kept: this tray names no `results` file.</p>}
      </>
    );
  }
  const left = papers.filter((x) => !marked[x.id] || marked[x.id] === LATER).length;
  return (
    <>
      <p className="muted">{papers.length ? `${left} of ${papers.length} still to decide.` : 'The tray is empty.'}</p>
      <ul className="rows">
        {papers.map((x) => (
          <li key={x.id}>
            <button onClick={() => setOpen(x)}>
              <span className="row-title">{x.title}</span>
              <span className="row-meta">{marked[x.id] ? `marked ${marked[x.id]}` : 'waiting'}</span>
            </button>
          </li>
        ))}
      </ul>
      <SavedNote widget={widget} saved={saved} />
    </>
  );
}
