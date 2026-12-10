import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { cabaneLink, useGameContext } from '../game/context';
import { imageBlob } from '../game/images';
import { appendLine, listAsks, listConversations, listMessages, listRooms, readText, type Ask, type ConversationRow, type Message } from '../source/api';
import type { Source } from '../source/types';
import type { Widget } from '../world/schema';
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
    case 'gallery':
      return <p className="muted">This gallery has no pictures.</p>;
    case 'unknown':
      return <UnknownPanel widget={widget} />;
  }
}

/** What the prompt says you can do with a widget. */
export const VERB: Record<Widget['type'], string> = {
  note: 'Read',
  chalkboard: 'Read',
  notebooks: 'Open',
  painting: 'Look at',
  gauge: 'Check',
  list: 'Read',
  flashcards: 'Practise',
  quiz: 'Take',
  page: 'Look at',
  mailbox: 'Check',
  gallery: 'Open',
  unknown: 'Open',
};
