import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { cabaneLink, useGameContext } from '../game/context';
import { imageBlob } from '../game/images';
import { appendLine, listMessages, type Message } from '../source/api';
import type { Widget } from '../world/schema';
import { Markdown } from './Markdown';
import { useAsync, type Async } from './useAsync';

// The pieces a widget's panel is built from. A panel is in its widget's folder
// (src/widgets/<type>/panel.tsx); everything here is plain HTML.

/** What a widget's panel is given. */
export type PanelProps<B extends object = Record<string, unknown>> = { widget: Widget<B> };

export { Markdown, cabaneLink, useAsync, useGameContext };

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

// ---- results: what an activity writes ----------------------------------------------

const csv = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const RESULTS_HEADER = 'date,widget,item,result';

/** Collects what was answered, and writes it to the widget's results file once: at the end, or on leaving early. */
export function useResults(widget: { id: string; results?: string }) {
  const { source } = useGameContext();
  const lines = useRef<string[]>([]);
  const [saved, setSaved] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');
  const record = useCallback((item: string, result: string) => lines.current.push([new Date().toISOString(), widget.id, item, result].map(csv).join(',')), [widget.id]);
  const flush = useCallback(async () => {
    if (!widget.results || !lines.current.length) return;
    const batch = lines.current.splice(0).join('\n');
    setSaved('saving');
    try {
      await appendLine(source, widget.results, batch, RESULTS_HEADER);
      setSaved('saved');
    } catch {
      setSaved('failed');
    }
  }, [source, widget.results]);
  // Leaving the panel early still keeps what was answered.
  useEffect(() => () => void flush(), [flush]);
  return { record, flush, saved };
}

export function SavedNote({ widget, saved }: { widget: { results?: string }; saved: string }) {
  if (!widget.results) return <p className="muted">This activity keeps no results: its file names no `results` path.</p>;
  if (saved === 'saving') return <p className="muted">Saving your results…</p>;
  if (saved === 'saved') return <p className="muted">Results added to {widget.results}.</p>;
  if (saved === 'failed') return <p className="error">The results couldn't be saved to {widget.results}.</p>;
  return null;
}
