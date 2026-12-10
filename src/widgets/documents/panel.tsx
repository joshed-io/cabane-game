import { useState } from 'react';
import { listFolder, readText } from '../../source/api';
import type { Source } from '../../source/types';
import type { DocumentsBody } from './fields';
import { CabaneLink, Loading, Markdown, cabaneLink, useAsync, useGameContext, when, type PanelProps } from '../../ui/kit';

type Doc = { file: string; title: string; updatedAt?: string };

const docTitle = (path: string) =>
  path
    .split('/')
    .pop()!
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[-_]+/g, ' ');

async function documents(source: Source, widget: PanelProps<DocumentsBody>['widget']): Promise<Doc[]> {
  const named: Doc[] = (widget.files ?? []).map((f) => ({ file: f.file, title: f.title ?? docTitle(f.file) }));
  const listed = widget.folder ? await listFolder(source, widget.folder, 'text/') : [];
  const seen = new Set(named.map((d) => d.file));
  const rest = listed
    .filter((f) => !seen.has(f.path))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((f) => ({ file: f.path, title: docTitle(f.name), updatedAt: f.updatedAt }));
  return [...named, ...rest].slice(0, widget.limit ?? 12);
}

function DocumentBody({ doc }: { doc: Doc }) {
  const { source } = useGameContext();
  const state = useAsync(() => readText(source, doc.file), [doc.file]);
  return (
    <>
      <Loading state={state} empty="There is nothing at that path.">
        {(text) => (/\.(md|markdown|txt)$/i.test(doc.file) ? <Markdown text={text ?? ''} /> : <pre>{text}</pre>)}
      </Loading>
      <CabaneLink to={cabaneLink(source, { file: doc.file })}>Open the file in Cabane</CabaneLink>
    </>
  );
}

export default function DocumentsPanel({ widget }: PanelProps<DocumentsBody>) {
  const { source } = useGameContext();
  const [open, setOpen] = useState<Doc | null>(null);
  const state = useAsync(() => documents(source, widget), [widget.id]);
  if (open) {
    return (
      <>
        <button className="back" onClick={() => setOpen(null)}>
          ← All documents
        </button>
        <h3>{open.title}</h3>
        <DocumentBody doc={open} />
      </>
    );
  }
  return (
    <Loading state={state} empty="No documents here yet.">
      {(docs: Doc[]) => (
        <ul className="rows">
          {docs.map((d) => (
            <li key={d.file}>
              <button onClick={() => setOpen(d)}>
                <span className="row-title">{d.title}</span>
                <span className="row-meta">
                  {d.updatedAt ? `${when(d.updatedAt)} · ` : ''}
                  {d.file}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Loading>
  );
}
