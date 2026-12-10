import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { cabaneLink, useGameContext } from '../game/context';
import { imageBlob } from '../game/images';
import { appendLine, listMessages, readText, type Message } from '../source/api';
import type { Source } from '../source/types';
import { RESULTS_HEADER, mergeRows, parseResults, resultLine, type ResultRow } from '../widgets/kit';
import type { Widget } from '../world/schema';
import { Markdown } from './Markdown';
import { useAsync, type Async } from './useAsync';

// The pieces a widget's panel is built from. A panel is in its widget's folder
// (src/widgets/<type>/panel.tsx); everything here is plain HTML.

/** What a widget's panel is given. */
export type PanelProps<B extends object = Record<string, unknown>> = { widget: Widget<B> };

export { Markdown, cabaneLink, mergeRows, useAsync, useGameContext };
export type { ResultRow };

/** What a fetch shows while it's under way, if it failed, or if it found nothing. */
export function Loading<T>({ state, children, empty }: { state: Async<T>; children: (value: T) => ReactNode; empty?: string }) {
  if (state.status === 'loading') return <p className="muted">Fetching…</p>;
  if (state.status === 'error') return <p className="error">{state.error.message}</p>;
  if (empty && (state.value === null || (Array.isArray(state.value) && state.value.length === 0))) return <p className="muted">{empty}</p>;
  return <>{children(state.value)}</>;
}

export function CabaneLink({ to, children }: { to: string | null; children: ReactNode }) {
  if (!to) return null;
  return (
    <a className="out" href={to} target="_blank" rel="noopener noreferrer">
      {children} ↗
    </a>
  );
}

/** A date as a person says it: a time today, a weekday this week, else the date. */
export const when = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const days = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (days < 1 && d.getDate() === new Date().getDate()) return time;
  if (days < 7) return `${d.toLocaleDateString([], { weekday: 'short' })} ${time}`;
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
};

/** The newest messages of a conversation, oldest first. */
export function Messages({ conversationId }: { conversationId: string }) {
  const { source } = useGameContext();
  const state = useAsync(() => listMessages(source, conversationId, 30), [conversationId]);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.status === 'ready') end.current?.scrollIntoView({ block: 'end' });
  }, [state.status]);
  return (
    <Loading state={state} empty="Nobody has written here yet.">
      {(messages: Message[]) => (
        <div className="messages">
          {messages.length >= 30 && <p className="muted">Showing the last 30 messages.</p>}
          {messages.map((m) => (
            <article key={m.id} className={`message ${m.role === 'user' ? 'person' : 'agent'}`}>
              <header>
                <b>{m.author ?? (m.role === 'user' ? 'someone' : 'agent')}</b>
                <time>{when(m.createdAt)}</time>
              </header>
              <Markdown text={m.body ?? ''} />
            </article>
          ))}
          <div ref={end} />
        </div>
      )}
    </Loading>
  );
}

/** An image from the workspace, as an <img>. */
export function WorkspaceImage({ path, alt }: { path: string; alt: string }) {
  const { source } = useGameContext();
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    let made: string | null = null;
    imageBlob(source, path).then(
      (blob) => {
        if (!alive) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      },
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [source, path]);
  if (failed) return <p className="error">The image didn't load.</p>;
  if (!url) return <p className="muted">Fetching…</p>;
  return <img className="picture" src={url} alt={alt} />;
}

// ---- results: what an activity writes, and reading it back ------------------------

/** Rows written in this visit, by workspace, file and widget: a panel closed and opened again, or a look, counts them before the file is read again. */
const visit = new Map<string, ResultRow[]>();
const watchers = new Set<() => void>();
const visitKey = (source: { workspace: { id: string } }, widget: { id: string; results?: string }) => `${source.workspace.id}|${widget.results ?? ''}|${widget.id}`;
const NONE: ResultRow[] = [];
/** Goes up with every row written, so something reading many widgets' rows knows to look again. */
let written = 0;

function remember(key: string, row: ResultRow) {
  visit.set(key, [...(visit.get(key) ?? []), row]);
  written++;
  for (const w of watchers) w();
}

const watch = (update: () => void) => {
  watchers.add(update);
  return () => void watchers.delete(update);
};

/** The rows a widget wrote in this visit. A look uses it to show a tick at once. */
export function useVisitRows(widget: { id: string; results?: string }, source: { workspace: { id: string } }): ResultRow[] {
  const key = visitKey(source, widget);
  const [rows, setRows] = useState(() => visit.get(key) ?? []);
  useEffect(() => {
    const update = () => setRows(visit.get(key) ?? []);
    update();
    watchers.add(update);
    return () => void watchers.delete(update);
  }, [key]);
  return rows;
}

/**
 * This visit's rows for any widget, for what goes over many of them (the door
 * lanterns, the map): the component redraws whenever a row is written anywhere.
 */
export function useVisitRowsOf(source: { workspace: { id: string } }): (widget: { id: string; results?: string }) => ResultRow[] {
  const at = useSyncExternalStore(watch, () => written);
  return useCallback((widget) => visit.get(visitKey(source, widget)) ?? NONE, [source, at]);
}

/** Writes one line at once, outside a panel: a timer that runs out while its panel is closed. */
export async function writeResult(source: Source, widget: { id: string; results?: string }, item: string, result: string): Promise<boolean> {
  const row: ResultRow = { date: new Date().toISOString(), widget: widget.id, item, result };
  remember(visitKey(source, widget), row);
  if (!widget.results) return false;
  try {
    await appendLine(source, widget.results, resultLine(row), RESULTS_HEADER);
    return true;
  } catch {
    return false;
  }
}

/**
 * Collects what was done, and writes it to the widget's results file: when
 * `flush` is called, and on closing the panel. With `readBack`, `rows` is what
 * this widget wrote there before, read when the panel opens, with this visit's
 * lines added: `null` until the file has been read, unless the widget carries
 * the `rows` its `hydrate` read, which stand in meanwhile.
 */
export function useResults(widget: { id: string; results?: string; rows?: ResultRow[] }, options: { readBack?: boolean } = {}) {
  const { source } = useGameContext();
  const key = visitKey(source, widget);
  const lines = useRef<string[]>([]);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const [saved, setSaved] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');
  const mine = useVisitRows(widget, source);
  const [read, setRead] = useState<ResultRow[] | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const readBack = options.readBack === true;
  useEffect(() => {
    if (!readBack || !widget.results) return;
    let alive = true;
    readText(source, widget.results).then(
      (text) => alive && setRead(parseResults(text).filter((r) => r.widget === widget.id)),
      (e: Error) => {
        if (!alive) return;
        setRead([]);
        setReadError(`${widget.results} couldn't be read: ${e.message}`);
      },
    );
    return () => {
      alive = false;
    };
  }, [readBack, source, widget.results, widget.id]);
  const record = useCallback(
    (item: string, result: string): ResultRow => {
      const row: ResultRow = { date: new Date().toISOString(), widget: widget.id, item, result };
      lines.current.push(resultLine(row));
      remember(key, row);
      return row;
    },
    [widget.id, key],
  );
  const flush = useCallback((): Promise<void> => {
    // One write at a time, so the first never races the second to create the file.
    queue.current = queue.current.then(async () => {
      if (!widget.results || !lines.current.length) return;
      const batch = lines.current.splice(0).join('\n');
      setSaved('saving');
      try {
        await appendLine(source, widget.results, batch, RESULTS_HEADER);
        setSaved('saved');
      } catch {
        setSaved('failed');
      }
    });
    return queue.current;
  }, [source, widget.results]);
  // Leaving the panel early still keeps what was answered.
  useEffect(() => () => void flush(), [flush]);
  const base = read ?? (widget.rows ? widget.rows : widget.results ? null : []);
  const rows = useMemo(() => (readBack && base ? mergeRows(base, mine) : null), [readBack, base, mine]);
  return { record, flush, saved, rows, readError };
}

export function SavedNote({ widget, saved }: { widget: { results?: string }; saved: string }) {
  if (!widget.results) return <p className="muted">This activity keeps no results: its file names no `results` path.</p>;
  if (saved === 'saving') return <p className="muted">Saving your results…</p>;
  if (saved === 'saved') return <p className="muted">Results added to {widget.results}.</p>;
  if (saved === 'failed') return <p className="error">The results couldn't be saved to {widget.results}.</p>;
  return null;
}
