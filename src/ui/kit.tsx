import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { cabaneLink, useGameContext } from '../game/context';
import { imageBlob } from '../game/images';
import { appendLine, batchWhole, listMessages, readText, type Message } from '../source/api';
import type { OpCall, OpResult, Source } from '../source/types';
import { RESULTS_HEADER, mergeRows, parseResults, resultLine, type ResultRow } from '../widgets/kit';
import { remember, visitKey, visitRows, visitVersion, watchVisit, type VisitRow } from '../widgets/visit';
import type { Widget } from '../world/schema';
import { Markdown } from './Markdown';
import { useAsync, type Async } from './useAsync';

// The pieces a widget's panel is built from. A panel is in its widget's folder
// (src/widgets/<type>/panel.tsx); everything here is plain HTML.
//
// A widget has four things it can do with data, and the hooks for each are here:
//
//   Read       what the level points it at, read when the cabin loads (`hydrate`
//              in its fields.ts) and again when its panel opens (`useFresh`)
//   Change     writing to the thing itself, where it lives (`useChange`, with the
//              writes in src/widgets/change.ts)
//   Log        a line of history that changes nothing else (`useResults`)
//   Remember   something private to the player, in the game's own memory (`keepInMind`)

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

// ---- what this visit did: shown at once, before the workspace is read again ------

const NONE: VisitRow[] = [];

/** The rows a widget logged, and the changes it made, in this visit. A look uses it to show a tick at once. */
export function useVisitRows(widget: { id: string }, source: { workspace: { id: string } }): VisitRow[] {
  const key = visitKey(source, widget);
  return useSyncExternalStore(watchVisit, () => visitRows(key));
}

/**
 * This visit's rows for any widget, for what goes over many of them (the door
 * lanterns, the map): the component redraws whenever a row is written anywhere.
 */
export function useVisitRowsOf(source: { workspace: { id: string } }): (widget: { id: string }) => VisitRow[] {
  const at = useSyncExternalStore(watchVisit, visitVersion);
  return useCallback((widget) => (at >= 0 ? visitRows(visitKey(source, widget)) : NONE), [source, at]);
}

// ---- Read: what a widget points at, read again when its panel opens ----------------

/**
 * Reads what a widget points at again, now: the cabin loaded it up to two
 * minutes ago, and a panel shows what is there as it opens. `null` until it
 * has been read. `again()` reads it once more, after a change.
 */
export function useFresh<T>(calls: () => OpCall[], apply: (results: OpResult[]) => T, deps: unknown[]): { value: T | null; error: string | null; again: () => void } {
  const { source } = useGameContext();
  const [state, setState] = useState<{ value: T | null; error: string | null }>({ value: null, error: null });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let alive = true;
    const made = calls();
    if (!made.length) return;
    batchWhole(source, made).then(
      (results) => alive && setState({ value: apply(results), error: null }),
      (e: Error) => alive && setState((s) => ({ value: s.value, error: e.message })),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, turn, ...deps]);
  const again = useCallback(() => setTurn((n) => n + 1), []);
  return { ...state, again };
}

// ---- Change: writing to the thing itself ---------------------------------------------

/**
 * Makes a widget's changes one at a time, and shows each at once. `change(item,
 * result, write)` notes what was done in this visit (so the room, the lanterns
 * and the map follow before anything is read again), then runs `write`, which
 * changes the thing where it lives (src/widgets/change.ts). When the write is
 * refused, the note is taken back with `undo` and `failed` says why.
 */
export function useChange(widget: { id: string }) {
  const { source } = useGameContext();
  const key = visitKey(source, widget);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const [state, setState] = useState<{ saving: number; failed: string | null }>({ saving: 0, failed: null });
  const change = useCallback(
    (item: string, result: string, write: (source: Source) => Promise<void>, undo?: string, at: number = Date.now()): Promise<boolean> => {
      remember(key, { date: new Date(at).toISOString(), widget: widget.id, item, result, change: true });
      setState((s) => ({ saving: s.saving + 1, failed: null }));
      const done = queue.current.then(async () => {
        try {
          await write(source);
          setState((s) => ({ ...s, saving: s.saving - 1 }));
          return true;
        } catch (e) {
          if (undo !== undefined) remember(key, { date: new Date().toISOString(), widget: widget.id, item, result: undo, change: true });
          setState((s) => ({ saving: s.saving - 1, failed: e instanceof Error ? e.message : String(e) }));
          return false;
        }
      });
      queue.current = done.then(() => undefined);
      return done;
    },
    [source, key, widget.id],
  );
  return { change, saving: state.saving > 0, failed: state.failed };
}

// ---- Remember: what the game keeps for the player, in its own memory ----------------

/**
 * Remembers one thing for this player, in the game's own memory and never in
 * the workspace: what was heard, what was seen. It is noted in this visit at
 * once, as `item` and `result`, and kept by the game's server under `key`.
 */
export function keepInMind(source: Source, widget: { id: string }, item: string, result: string, key: string, value: unknown): void {
  remember(visitKey(source, widget), { date: new Date().toISOString(), widget: widget.id, item, result });
  void source.keep?.(key, value).catch(() => {
    // Not kept: it counts for this visit, and is new again at the next.
  });
}

// ---- Log: a line of history, and reading it back ------------------------------------

const remembered = (source: { workspace: { id: string } }, widget: { id: string }, row: ResultRow) => remember(visitKey(source, widget), row);

/** Writes one line at once, outside a panel: a timer that runs out while its panel is closed. */
export async function writeResult(source: Source, widget: { id: string; results?: string }, item: string, result: string): Promise<boolean> {
  const row: ResultRow = { date: new Date().toISOString(), widget: widget.id, item, result };
  remembered(source, widget, row);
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
      remembered(source, widget, row);
      return row;
    },
    [widget.id, source],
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
