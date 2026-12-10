import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { cabaneLink, useGameContext } from '../game/context';
import { imageBlob } from '../game/images';
import { dueSoon } from '../game/widgets';
import { appendLine, listAsks, listConversations, listFolder, listMessages, listRooms, readText, type Ask, type ConversationRow, type Message } from '../source/api';
import type { Source } from '../source/types';
import type { Pin, Widget } from '../world/schema';
import { Markdown } from './Markdown';
import { useAsync, type Async } from './useAsync';

// What opens when the player uses a widget: one panel per type, all plain 2D.
// The world shows that something is there; the panel is where it's read.

type Of<T extends Widget['type']> = Extract<Widget, { type: T }>;

function Loading<T>({ state, children, empty }: { state: Async<T>; children: (value: T) => ReactNode; empty?: string }) {
  if (state.status === 'loading') return <p className="muted">Fetching…</p>;
  if (state.status === 'error') return <p className="error">{state.error.message}</p>;
  if (empty && (state.value === null || (Array.isArray(state.value) && state.value.length === 0))) return <p className="muted">{empty}</p>;
  return <>{children(state.value)}</>;
}

function CabaneLink({ to, children }: { to: string | null; children: ReactNode }) {
  if (!to) return null;
  return (
    <a className="out" href={to} target="_blank" rel="noopener noreferrer">
      {children} ↗
    </a>
  );
}

const when = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const days = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (days < 1 && d.getDate() === new Date().getDate()) return time;
  if (days < 7) return `${d.toLocaleDateString([], { weekday: 'short' })} ${time}`;
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
};

// ---- note ------------------------------------------------------------------------

function NotePanel({ widget }: { widget: Of<'note'> }) {
  const { source } = useGameContext();
  const state = useAsync(async () => widget.text ?? (widget.file ? await readText(source, widget.file) : null), [widget.id]);
  return (
    <>
      <Loading state={state} empty="Nothing is written here yet.">
        {(text) => <Markdown text={text ?? ''} />}
      </Loading>
      {widget.file && <CabaneLink to={cabaneLink(source, { file: widget.file })}>Open the file in Cabane</CabaneLink>}
    </>
  );
}

// ---- messages --------------------------------------------------------------------

function Messages({ conversationId }: { conversationId: string }) {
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

async function chatConversation(source: Source, widget: Of<'chalkboard'>): Promise<string | null> {
  if (widget.conversation) return widget.conversation;
  const rooms = await listRooms(source);
  return rooms.find((r) => r.slug === widget.chat?.room)?.mainConversationId ?? null;
}

function ChalkboardPanel({ widget }: { widget: Of<'chalkboard'> }) {
  const { source } = useGameContext();
  const state = useAsync(() => chatConversation(source, widget), [widget.id]);
  return (
    <Loading state={state} empty="This chalkboard points at a room that isn't there.">
      {(id) => (
        <>
          <Messages conversationId={id!} />
          <CabaneLink to={cabaneLink(source, { conversation: id! })}>Open the chat in Cabane</CabaneLink>
        </>
      )}
    </Loading>
  );
}

function NotebooksPanel({ widget }: { widget: Of<'notebooks'> }) {
  const { source } = useGameContext();
  const [open, setOpen] = useState<ConversationRow | null>(null);
  const state = useAsync(() => listConversations(source, widget.conversations.room, widget.conversations.limit ?? 12), [widget.id]);
  if (open) {
    return (
      <>
        <button className="back" onClick={() => setOpen(null)}>
          ← All notebooks
        </button>
        <h3>{open.title ?? 'Untitled'}</h3>
        {open.summary?.text && (
          <details className="summary">
            <summary>Summary</summary>
            <Markdown text={open.summary.text} />
          </details>
        )}
        <Messages conversationId={open.id} />
        <CabaneLink to={cabaneLink(source, { conversation: open.id })}>Open the conversation in Cabane</CabaneLink>
      </>
    );
  }
  return (
    <Loading state={state} empty="No conversations in this room yet.">
      {(rows: ConversationRow[]) => (
        <ul className="rows">
          {rows.map((c) => (
            <li key={c.id}>
              <button onClick={() => setOpen(c)}>
                <span className="row-title">{c.title ?? 'Untitled'}</span>
                <span className="row-meta">
                  {when(c.updatedAt)} · {c.messageCount} {c.messageCount === 1 ? 'message' : 'messages'}
                </span>
                {(c.summary?.text || c.lastMessage?.preview) && <span className="row-text">{c.summary?.text ?? c.lastMessage?.preview}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Loading>
  );
}

// ---- pictures and dashboards -----------------------------------------------------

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

function PaintingPanel({ widget }: { widget: Of<'painting'> }) {
  const { source } = useGameContext();
  return (
    <>
      <WorkspaceImage path={widget.image} alt={widget.title ?? widget.label} />
      {widget.caption && <Markdown text={widget.caption} />}
      {widget.image.startsWith('/') && <CabaneLink to={cabaneLink(source, { file: widget.image })}>Open the file in Cabane</CabaneLink>}
    </>
  );
}

function GaugePanel({ widget }: { widget: Of<'gauge'> }) {
  const max = widget.max ?? Math.max(widget.value, 1);
  return (
    <>
      <p className="big-number">
        {widget.value}
        {widget.max !== undefined && <small> / {widget.max}</small>}
        {widget.unit && <small> {widget.unit}</small>}
      </p>
      <div className="bar" role="meter" aria-valuenow={widget.value} aria-valuemin={0} aria-valuemax={max}>
        <span style={{ width: `${Math.max(0, Math.min(100, (widget.value / max) * 100))}%` }} />
      </div>
      {widget.detail && <Markdown text={widget.detail} />}
    </>
  );
}

function ListPanel({ widget }: { widget: Of<'list'> }) {
  if (!widget.items.length) return <p className="muted">Nothing on the list.</p>;
  return (
    <ul className="checklist">
      {widget.items.map((item, i) => {
        const it = typeof item === 'string' ? { text: item, detail: undefined, done: false } : item;
        return (
          <li key={i} className={it.done ? 'done' : ''}>
            <span className="tick">{it.done ? '✓' : '·'}</span>
            <span>
              {it.text}
              {it.detail && <small>{it.detail}</small>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function PagePanel({ widget }: { widget: Of<'page'> }) {
  const { source } = useGameContext();
  const link = cabaneLink(source, { file: widget.path });
  return (
    <>
      <p>
        This room has a page in Cabane, at <code>{widget.path}</code>. The game doesn't draw pages: what a room wants shown in here, it lists in its room file.
      </p>
      {link ? <CabaneLink to={link}>Open the page in Cabane</CabaneLink> : <p className="muted">The demo has no Cabane to open it in.</p>}
    </>
  );
}

function UnknownPanel({ widget }: { widget: Of<'unknown'> }) {
  return (
    <>
      <p>
        The room's file lists a widget of type <code>{widget.originalType}</code>. This version of the game doesn't know how to draw that type, or the entry is missing a field it needs, so it's a crate. This is what the file says:
      </p>
      <pre>{JSON.stringify(widget.raw, null, 2)}</pre>
    </>
  );
}

function MailboxPanel({ widget }: { widget: Of<'mailbox'> }) {
  const { source } = useGameContext();
  const state = useAsync(() => listAsks(source, widget.target), [widget.id]);
  const base = source.workspace.url;
  return (
    <Loading state={state} empty="Nothing is waiting on you.">
      {(asks: Ask[]) => (
        <ul className="rows letters">
          {asks.map((a) => (
            <li key={a.id}>
              <div className="letter">
                {a.questions.map((q, i) => (
                  <span key={i} className="row-title">
                    {q}
                  </span>
                ))}
                <span className="row-meta">
                  {a.asker?.name ?? a.asker?.handle ?? 'An agent'} · {when(a.createdAt)} · in {a.conversationTitle ?? 'a conversation'}
                </span>
                {base && (
                  <a className="out" href={`${base}?chat=1&chatConversation=${a.conversationId}&chatMessage=${a.messageId}`} target="_blank" rel="noopener noreferrer">
                    Answer in Cabane ↗
                  </a>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Loading>
  );
}

// ---- activities ------------------------------------------------------------------

const csv = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const RESULTS_HEADER = 'date,widget,item,result';

/** Collects what was answered, and writes it to the widget's results file once: at the end, or on leaving early. */
function useResults(widget: { id: string; results?: string }) {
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

function SavedNote({ widget, saved }: { widget: { results?: string }; saved: string }) {
  if (!widget.results) return <p className="muted">This activity keeps no results: its file names no `results` path.</p>;
  if (saved === 'saving') return <p className="muted">Saving your results…</p>;
  if (saved === 'saved') return <p className="muted">Results added to {widget.results}.</p>;
  if (saved === 'failed') return <p className="error">The results couldn't be saved to {widget.results}.</p>;
  return null;
}

function FlashcardsPanel({ widget }: { widget: Of<'flashcards'> }) {
  // Cards marked "again" come back at the end of the deck, once.
  const [deck, setDeck] = useState(() => widget.cards.map((card, index) => ({ card, index, retry: false })));
  const [at, setAt] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState(0);
  const { record, flush, saved } = useResults(widget);
  const current = deck[at];
  const done = !current;

  const answer = useCallback(
    (ok: boolean) => {
      if (!current) return;
      if (!current.retry) {
        record(current.card.front, ok ? 'known' : 'again');
        if (ok) setKnown((n) => n + 1);
      }
      if (!ok && !current.retry) setDeck((d) => [...d, { ...current, retry: true }]);
      setFlipped(false);
      setAt((n) => n + 1);
    },
    [current, record],
  );

  useEffect(() => {
    if (done) void flush();
  }, [done, flush]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (done) return;
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (flipped && (e.code === 'Digit1' || e.code === 'ArrowLeft')) answer(false);
      else if (flipped && (e.code === 'Digit2' || e.code === 'ArrowRight')) answer(true);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [done, flipped, answer]);

  if (done) {
    return (
      <div className="activity-end">
        <p className="big-number">
          {known}
          <small> / {widget.cards.length}</small>
        </p>
        <p>known on the first try.</p>
        <SavedNote widget={widget} saved={saved} />
      </div>
    );
  }
  return (
    <div className="activity">
      <p className="progress">
        Card {Math.min(at + 1, deck.length)} of {deck.length}
        {current.retry && ' · again'}
      </p>
      <button className={`card ${flipped ? 'flipped' : ''}`} onClick={() => setFlipped((f) => !f)} aria-label={flipped ? 'Show the front' : 'Show the answer'}>
        {current.card.image && <WorkspaceImage path={current.card.image} alt="" />}
        <span className="card-text">{flipped ? current.card.back : current.card.front}</span>
        {!flipped && current.card.hint && <span className="card-hint">{current.card.hint}</span>}
        <span className="card-side">{flipped ? 'answer' : 'Space to turn it over'}</span>
      </button>
      <div className="choices">
        <button disabled={!flipped} onClick={() => answer(false)}>
          <kbd>1</kbd> Again
        </button>
        <button disabled={!flipped} onClick={() => answer(true)}>
          <kbd>2</kbd> Got it
        </button>
      </div>
    </div>
  );
}

function QuizPanel({ widget }: { widget: Of<'quiz'> }) {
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

// ---- the board -------------------------------------------------------------------

/** Todos ticked in this visit, by board: a board that's closed and opened again remembers. */
const ticked = new Map<string, Set<string>>();

const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

function dueText(due: string): string {
  const d = new Date(due);
  const days = Math.round((midnight(d) - midnight(new Date())) / 86_400_000);
  if (days < -1) return `${-days} days late`;
  if (days === -1) return 'due yesterday';
  if (days === 0) return 'due today';
  if (days === 1) return 'due tomorrow';
  if (days < 14) return `due in ${days} days`;
  return `due ${d.toLocaleDateString([], { day: 'numeric', month: 'short' })}`;
}

function BoardPanel({ widget }: { widget: Of<'board'> }) {
  const { source } = useGameContext();
  const { record, saved } = useResults(widget);
  const [mine, setMine] = useState(() => new Set(ticked.get(widget.id)));
  const toggle = (pin: Pin) => {
    const next = new Set(mine);
    if (next.has(pin.text)) next.delete(pin.text);
    else next.add(pin.text);
    record(pin.text, next.has(pin.text) ? 'done' : 'not done');
    ticked.set(widget.id, next);
    setMine(next);
  };
  if (!widget.pins.length) return <p className="muted">Nothing is pinned here.</p>;
  const todos = widget.pins.some((p) => p.kind === 'todo');
  return (
    <>
      <ul className="pins">
        {widget.pins.map((pin, i) => {
          const done = pin.done || mine.has(pin.text);
          const hot = !done && (pin.urgent || dueSoon(pin));
          return (
            <li key={i} className={`pin ${pin.colour} ${pin.kind}${done ? ' done' : ''}${hot ? ' hot' : ''}`}>
              {pin.kind === 'photo' && pin.image && <WorkspaceImage path={pin.image} alt={pin.text} />}
              <div className="pin-head">
                {pin.kind === 'todo' && (
                  <button className="tick-box" role="checkbox" aria-checked={done} aria-label={done ? 'Done' : 'Mark as done'} disabled={pin.done} onClick={() => toggle(pin)}>
                    {done ? '✓' : ''}
                  </button>
                )}
                {pin.text && <span className="pin-text">{pin.text}</span>}
              </div>
              {(pin.due || pin.urgent) && (
                <span className="pin-due">
                  {pin.urgent && 'Don’t miss'}
                  {pin.urgent && pin.due && ' · '}
                  {pin.due && dueText(pin.due)}
                </span>
              )}
              {pin.detail && <Markdown text={pin.detail} />}
              {pin.conversation && <CabaneLink to={cabaneLink(source, { conversation: pin.conversation })}>Open the conversation</CabaneLink>}
              {pin.file && <CabaneLink to={cabaneLink(source, { file: pin.file })}>Open the file</CabaneLink>}
            </li>
          );
        })}
      </ul>
      {todos && !widget.results && <p className="muted">Ticks here last for this visit: the board names no `results` file to keep them in.</p>}
      {todos && widget.results && saved === 'idle' && mine.size > 0 && <p className="muted">What you ticked is written to {widget.results} when you close the board.</p>}
      {saved === 'failed' && <p className="error">The ticks couldn't be saved to {widget.results}.</p>}
    </>
  );
}

// ---- documents -------------------------------------------------------------------

type Doc = { file: string; title: string; updatedAt?: string };

const docTitle = (path: string) =>
  path
    .split('/')
    .pop()!
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[-_]+/g, ' ');

async function documents(source: Source, widget: Of<'documents'>): Promise<Doc[]> {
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

function DocumentsPanel({ widget }: { widget: Of<'documents'> }) {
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

// ---- the chart -------------------------------------------------------------------

function ChartPanel({ widget }: { widget: Of<'chart'> }) {
  const { values, goal, labels, unit } = widget;
  const W = 640;
  const H = 260;
  const box = { x: 46, y: 14, w: W - 60, h: H - 46 };
  const lo = Math.min(...values, goal ?? Infinity);
  const hi = Math.max(...values, goal ?? -Infinity);
  const pad = (hi - lo || 1) * 0.12;
  const px = (i: number) => (widget.draw === 'bars' ? box.x + (box.w / values.length) * (i + 0.5) : box.x + (i / (values.length - 1)) * box.w);
  const py = (v: number) => box.y + box.h - ((v - (lo - pad)) / (hi - lo + 2 * pad)) * box.h;
  const last = values[values.length - 1]!;
  const first = values[0]!;
  const delta = last - first;
  const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
  // A label under every point when there are few; otherwise the first, the middle and the last.
  const shown = values.length <= 8 ? values.map((_, i) => i) : [0, Math.floor((values.length - 1) / 2), values.length - 1];
  return (
    <>
      <p className="big-number">
        {fmt(last)}
        {unit && <small> {unit}</small>}
        <small className="delta">
          {' '}
          {delta > 0 ? '▲' : delta < 0 ? '▼' : '■'} {fmt(Math.abs(delta))} since {labels?.[0] || 'the start'}
        </small>
      </p>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${widget.label}: ${values.map(fmt).join(', ')}`}>
        {[lo, (lo + hi) / 2, hi].map((v, i) => (
          <g key={i}>
            <line x1={box.x} x2={box.x + box.w} y1={py(v)} y2={py(v)} className="rule" />
            <text x={box.x - 8} y={py(v) + 4} textAnchor="end">
              {fmt(v)}
            </text>
          </g>
        ))}
        {goal !== undefined && (
          <>
            <line x1={box.x} x2={box.x + box.w} y1={py(goal)} y2={py(goal)} className="goal" />
            <text x={box.x + box.w} y={py(goal) - 6} textAnchor="end" className="goal-text">
              goal {fmt(goal)}
            </text>
          </>
        )}
        {widget.draw === 'bars' ? (
          values.map((v, i) => {
            const bw = Math.min(40, (box.w / values.length) * 0.66);
            return <rect key={i} x={px(i) - bw / 2} y={py(v)} width={bw} height={Math.max(0, box.y + box.h - py(v))} className={i === values.length - 1 ? 'bar last' : 'bar'} />;
          })
        ) : (
          <>
            <polyline points={values.map((v, i) => `${px(i)},${py(v)}`).join(' ')} className="line" />
            {values.map((v, i) => (
              <circle key={i} cx={px(i)} cy={py(v)} r={i === values.length - 1 ? 5 : 2.5} className={i === values.length - 1 ? 'dot last' : 'dot'} />
            ))}
          </>
        )}
        <line x1={box.x} x2={box.x + box.w} y1={box.y + box.h} y2={box.y + box.h} className="axis" />
        {labels &&
          shown.map((i) => (
            <text key={i} x={px(i)} y={H - 10} textAnchor={i === 0 && widget.draw !== 'bars' ? 'start' : i === values.length - 1 && widget.draw !== 'bars' ? 'end' : 'middle'}>
              {labels[i]}
            </text>
          ))}
      </svg>
      {widget.detail && <Markdown text={widget.detail} />}
    </>
  );
}

// ---- the sign --------------------------------------------------------------------

function SignPanel({ widget }: { widget: Of<'sign'> }) {
  return (
    <>
      <p className="sign-text">{widget.text}</p>
      {widget.detail && <Markdown text={widget.detail} />}
    </>
  );
}

export function Panel({ widget }: { widget: Widget }) {
  switch (widget.type) {
    case 'note':
      return <NotePanel widget={widget} />;
    case 'chalkboard':
      return <ChalkboardPanel widget={widget} />;
    case 'notebooks':
      return <NotebooksPanel widget={widget} />;
    case 'painting':
      return <PaintingPanel widget={widget} />;
    case 'gauge':
      return <GaugePanel widget={widget} />;
    case 'list':
      return <ListPanel widget={widget} />;
    case 'flashcards':
      return <FlashcardsPanel widget={widget} />;
    case 'quiz':
      return <QuizPanel widget={widget} />;
    case 'page':
      return <PagePanel widget={widget} />;
    case 'mailbox':
      return <MailboxPanel widget={widget} />;
    case 'board':
      return <BoardPanel widget={widget} />;
    case 'documents':
      return <DocumentsPanel widget={widget} />;
    case 'chart':
      return <ChartPanel widget={widget} />;
    case 'sign':
      return <SignPanel widget={widget} />;
    case 'gallery':
      return <p className="muted">This gallery has no pictures.</p>;
    case 'unknown':
      return <UnknownPanel widget={widget} />;
  }
}
