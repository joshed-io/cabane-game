import { entryDate, eventText } from '../../shared/dates.mjs';
import { useEffect, useState, useRef } from 'react';
import { explain } from '../account/api';
import { useGameContext } from '../game/context';
import { imageUrl, type Widget } from '../world/schema';
import { clock } from '../widgets/timer/fields';
import { timer, left, useSession } from '../widgets/timer/session';
import { Markdown } from './Markdown';

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(interval);
  }, []);
  return (
    <div className="reading">
      <span>{now.toLocaleDateString(undefined, { dateStyle: 'full' })}</span>
      <strong>{now.toLocaleTimeString()}</strong>
    </div>
  );
}

function ValueForm({ widget: w, minutes = false }: PanelProps & { minutes?: boolean }) {
  const { source } = useGameContext();
  const c = w.content;
  const value = minutes ? (c?.minutes ?? 5) : (c?.value ?? 0);
  const [draft, set] = useState<string>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  // The write resolves before the snapshot refresh. Keep a running total for
  // quick presses and send each change in order, even if the panel closes.
  const counter = useRef({ value, pending: 0, tail: Promise.resolve(), sent: [] as number[] });
  useEffect(() => {
    // A refresh can skip several writes or echo just the first of a burst.
    const queue = counter.current;
    const index = queue.sent.indexOf(value);
    if (index >= 0) queue.sent.splice(0, index + 1);
    else queue.sent.length = 0;
    if (!queue.sent.length) queue.value = value;
  }, [c, value]);

  function save(change: (previous: number) => number) {
    const queue = counter.current;
    queue.pending++;
    wait(true);
    fail('');
    queue.tail = queue.tail.then(async () => {
      const next = change(queue.value);
      if (next !== queue.value) queue.sent.push(next);
      try {
        const content = minutes ? { minutes: next } : { ...c, label: c?.label ?? w.label, value: next };
        await source.write('set_content', { id: w.id, content });
        queue.value = next;
        set(undefined);
      } catch (e) {
        if (queue.sent.at(-1) === next) queue.sent.pop();
        fail(explain(e));
      } finally {
        queue.pending--;
        if (!queue.pending) wait(false);
      }
    });
  }
  return (
    <>
      {!minutes && (
        <div className="row">
          <button onClick={() => save((n) => n - 1)}>−1</button>
          <button onClick={() => save((n) => n + 1)}>+1</button>
        </div>
      )}
      <form
        className="editor"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) save(() => Number(draft ?? value));
        }}
      >
        <label className="field">
          {minutes ? 'Minutes' : 'Value'}
          <input
            type="number"
            required
            min={minutes ? 1 : -1e9}
            max={minutes ? 1440 : 1e9}
            step={minutes ? 1 : 'any'}
            readOnly={busy}
            value={draft ?? value}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <button aria-disabled={busy}>Set</button>
      </form>
      {error && <p role="alert">{error}</p>}
    </>
  );
}

function Timer({ widget }: PanelProps) {
  const id = widget.id;
  const minutes = widget.content?.minutes ?? 5;
  const session = useSession(id);
  const owner = { widget: { id, minutes } };
  return (
    <>
      <div className="reading">
        <span>{session ? (session.since ? 'Time left' : 'Paused') : 'Duration'}</span>
        <strong role="timer">{clock(session ? left(session) : minutes * 60000)}</strong>
      </div>
      <div className="row">
        <button className="primary" onClick={() => (session?.since ? timer.pause(id) : timer.start(owner))}>
          {session?.since ? 'Pause' : 'Start'}
        </button>
        <button onClick={() => timer.stop(owner)}>Reset</button>
      </div>
      {session ? <small>Reset to change the length.</small> : <ValueForm widget={widget} minutes />}
    </>
  );
}

function Deck({ widget }: PanelProps) {
  const cards = widget.content?.cards ?? [];
  const [index, select] = useState(0);
  const [back, flip] = useState(false);
  const current = Math.min(index, cards.length - 1);
  const card = cards[current];
  const turn = useRef<HTMLButtonElement>(null);
  function move(delta: number) {
    if (current + delta < 0 || current + delta >= cards.length) return;
    select(current + delta);
    flip(false);
    turn.current?.focus();
  }
  useEffect(() => {
    // A click on reading text leaves focus on the dialog, outside the deck.
    const dialog = turn.current?.closest('dialog');
    if (!dialog) return;
    function keys(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      if (
        e.defaultPrevented ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.isComposing ||
        target.isContentEditable ||
        target.closest('input,textarea,select')
      )
        return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        move(e.key === 'ArrowRight' ? 1 : -1);
      } else if (e.key === ' ') {
        e.preventDefault();
        if (!e.repeat) flip((side) => !side);
      }
    }
    dialog.addEventListener('keydown', keys);
    return () => dialog.removeEventListener('keydown', keys);
  }, [current, cards.length]);
  if (!card) return <p>No cards yet.</p>;
  return (
    <section className="deck">
      <div aria-live="polite">
        <small>
          {current + 1} of {cards.length} · {back ? 'Back' : 'Front'}
        </small>
        <article className="page">
          <Markdown text={back ? card.back : card.front} />
        </article>
      </div>
      <div className="row">
        <button className="primary" ref={turn} onClick={() => flip(!back)}>
          Turn card
        </button>
        <button disabled={!current} onClick={() => move(-1)}>
          Previous
        </button>
        <button disabled={current === cards.length - 1} onClick={() => move(1)}>
          Next
        </button>
      </div>
      <small>Space to turn · ← → to move · Enter to activate a button</small>
    </section>
  );
}
function Link({ url }: { url?: string }) {
  return url && /^https:\/\//i.test(url) ? (
    <a href={url} target="_blank" rel="noreferrer">
      Open link ↗
    </a>
  ) : null;
}
type PanelProps = { widget: Widget };
type Rows = 'plain' | 'tasks' | 'mixed' | 'dates' | 'tray';
const Dates = (props: PanelProps) => <ShapePanel {...props} rowsMode="dates" />;
const Tasks = (props: PanelProps) => <ShapePanel {...props} rowsMode="tasks" />;
const panels: Record<string, React.ComponentType<PanelProps>> = {
  calendar: Dates,
  month: Dates,
  upcoming: Dates,
  timeline: Dates,
  checklist: Tasks,
  tray: (props) => <ShapePanel {...props} rowsMode="tray" />,
  flashcards: (props) => <ShapePanel {...props} deck />,
  board: (props) => <ShapePanel {...props} rowsMode="mixed" />,
  timer: Timer,
  clock: Clock,
};

export function Panel(props: PanelProps) {
  const Body = panels[props.widget.kind] ?? ShapePanel;
  return <Body {...props} />;
}

function ShapePanel({ widget: w, rowsMode = 'plain', deck = false }: PanelProps & { rowsMode?: Rows; deck?: boolean }) {
  const { source } = useGameContext();
  const [draft, set] = useState<string>();
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);
  const { id, shape } = w;
  const dated = shape === 'list' && rowsMode === 'dates';
  const [date, setDate] = useState('');
  const entries = w.content?.items ?? [];
  const rows = dated ? [...entries].sort((a, b) => entryDate(a).localeCompare(entryDate(b))) : entries;
  const tray = rowsMode === 'tray';
  const [paper, show] = useState(0);
  const current = Math.min(paper, Math.max(0, rows.length - 1));
  const ticks = (done?: boolean) => tray || rowsMode === 'tasks' || (rowsMode === 'mixed' && done !== undefined);
  const editable = shape === 'words' || shape === 'question';
  const [linkDraft, setLink] = useState<string>();
  const changed = draft !== undefined || linkDraft !== undefined;
  const [editing, edit] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  function read() {
    edit(false);
    requestAnimationFrame(() => editButton.current?.closest('dialog')?.focus());
  }
  const c = w.content ?? {};
  async function write(name: string, args: object, keepDraft = false) {
    if (busy) return;
    wait(true);
    fail('');
    try {
      await source.write(name, { id, ...args });
      if (!keepDraft) {
        set(undefined);
        setLink(undefined);
        setDate('');
        if (editing) read();
      }
    } catch (e) {
      fail(explain(e));
    } finally {
      wait(false);
    }
  }
  const answer = (value: string) => write('set_content', { content: { ...c, prompt: c.prompt ?? '', answer: value } });
  const editor =
    shape &&
    {
      words: ['Edit text', 'Save text'],
      question: ['Your answer', 'Save answer'],
      pages: ['New page', 'Add page'],
      feed: ['New line', 'Add line'],
      list: ['New item', 'Add item'],
      duration: null,
      number: null,
      pictures: null,
      series: null,
    }[shape];
  const text = draft ?? (shape === 'words' ? c.text : shape === 'question' ? c.answer : '') ?? '';
  function submit() {
    if (shape === 'words') {
      const content = { ...c, text };
      if (linkDraft !== undefined) {
        if (linkDraft.trim()) content.link = linkDraft.trim();
        else delete content.link;
      }
      return write('set_content', { content });
    }
    if (shape === 'question') return answer(text);
    const entry = { id: crypto.randomUUID(), text, ...(dated ? { date } : {}) };
    const at = new Date().toISOString();
    if (shape === 'feed') return write('add_lines', { lines: [{ ...entry, at, who: 'player' }] });
    return write('update_items', { items: [shape === 'pages' ? { ...entry, date: at.slice(0, 10) } : entry] });
  }
  return (
    <>
      {!shape && (
        <p>
          {w.place.surface === 'floor' ? 'Freestanding' : 'Wall-mounted'} {w.kind} · {Math.round(w.place.size * 100)}% size
        </p>
      )}
      {shape === 'words' && !editing && (
        <>
          {(c.picture || c.url) && (
            <img className="words-photo" key={imageUrl(source.id, c)} referrerPolicy="no-referrer"
              src={imageUrl(source.id, c)} alt={w.title} onError={e => e.currentTarget.hidden = true} />
          )}
          {c.text ? <Markdown text={c.text} /> : !c.picture && !c.url && !c.link && <p>Blank {w.kind}</p>}
          <Link url={c.link} />
        </>
      )}
      {tray &&
        (rows.length ? (
          <div className="row">
            <button aria-disabled={!current} onClick={() => current > 0 && show(current - 1)}>
              Previous
            </button>
            <span aria-live="polite">
              {current + 1} of {rows.length}
            </span>
            <button aria-disabled={current + 1 >= rows.length} onClick={() => current + 1 < rows.length && show(current + 1)}>
              Next
            </button>
          </div>
        ) : (
          <p>Tray empty.</p>
        ))}
      {shape === 'list' &&
        (tray ? rows.slice(current, current + 1) : rows).map((i) => (
          <section className="item" key={i.id}>
            {dated && <strong>{entryDate(i) || 'Missing date'} </strong>}
            {ticks(i.done) ? (
              <label>
                <input
                  aria-disabled={busy}
                  type="checkbox"
                  checked={!!i.done}
                  onChange={() => write('update_items', { items: [{ id: i.id, done: !i.done }] }, true)}
                />
                <span>{i.text}</span>
              </label>
            ) : (
              <span>{dated ? eventText(i) : i.text}</span>
            )}
            {i.detail && <Markdown text={i.detail} />}
            <Link url={i.link} />
          </section>
        ))}
      {shape === 'number' && c.value !== undefined && (
        <div className="reading">
          <span>{c.label}</span>
          <strong>
            {c.value}{' '}
            <small>
              {c.max !== undefined && '/ ' + c.max} {c.unit}
            </small>
          </strong>
          {c.max !== undefined && c.max > 0 && c.value >= 0 && c.value <= c.max && (
            <progress aria-label={c.label || w.label} value={c.value} max={c.max} />
          )}
        </div>
      )}
      {shape === 'number' && <ValueForm widget={w} />}
      {shape === 'series' && c.points && (
        <section>
          <h3>{c.label}</h3>
          <dl className="series">
            {c.points.map((p, i) => (
              <div key={i}>
                <dt>
                  {p.t} {p.label}
                </dt>
                <dd>{p.v}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {shape === 'pictures' && c.pictures && (
        <div className="gallery">
          {c.pictures.map((p, i) => (
            <figure key={i}>
              <img loading="lazy" referrerPolicy="no-referrer" src={imageUrl(source.id, p)} alt={p.caption ?? ''} />
              {p.caption && <figcaption>{p.caption}</figcaption>}
            </figure>
          ))}
        </div>
      )}
      {(c.pages ?? c.lines)?.map((p) => (
        <article className={shape === 'feed' ? 'entry' : 'page'} key={p.id}>
          {(p.title || p.who) && <h3>{p.title ?? p.who}</h3>}
          <small className="muted">{p.date ?? p.at}</small>
          <Markdown text={p.text} />
        </article>
      ))}
      {shape === 'question' && (
        <>
          {deck && <Deck widget={w} />}
          <Markdown text={c.prompt ?? ''} />
          {!deck &&
            c.cards?.map((card) => (
              <details className="card" key={card.id}>
                <summary>{card.front}</summary>
                <div>{card.back}</div>
              </details>
            ))}
          {!editing &&
            c.options?.map((o) => (
              <button key={o.id} aria-pressed={c.answer === o.id} aria-disabled={busy} onClick={() => answer(o.id)}>
                {c.answer === o.id ? '✓ ' : ''}
                {o.text}
              </button>
            ))}
          {!editing && c.answer && !c.options?.some((o) => o.id === c.answer) && <Markdown text={c.answer} />}
        </>
      )}
      {!w.content && !tray && !deck && shape && shape !== 'words' && !editing && <p>Nothing here yet.</p>}
      {editable && !editing && (
        <button
          className="edit-start"
          ref={editButton}
          onClick={() => {
            edit(true);
            requestAnimationFrame(() => field.current?.focus());
          }}
        >
          {shape === 'words' ? 'Edit' : c.answer ? 'Edit answer' : deck ? 'Answer deck prompt' : 'Answer'}
        </button>
      )}
      {editor && (!editable || editing) && (
        <form
          className="editor"
          onReset={
            editable
              ? (e) => {
                  e.preventDefault();
                  if (!busy) read();
                }
              : undefined
          }
          onSubmit={(e) => {
            e.preventDefault();
            if (changed && (text.trim() || shape === 'words')) void submit();
          }}
        >
          {dated && (
            <label className="field">
              Date
              <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
          )}
          <label className="field">
            {editor[0]}
            <textarea
              readOnly={busy}
              ref={field}
              rows={editable ? 10 : shape === 'pages' ? 4 : 2}
              maxLength={32000}
              value={text}
              onChange={(e) => set(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  if (!e.repeat) e.currentTarget.form?.requestSubmit();
                }
              }}
            />
          </label>
          {shape === 'words' && (
            <label className="field">
              Link (optional)
              <input type="url" placeholder="https://" maxLength={2048} readOnly={busy}
                value={linkDraft ?? c.link ?? ''} onChange={e => setLink(e.target.value)} />
            </label>
          )}
          <div className="row">
            <button className="primary" disabled={busy || !changed || (!text.trim() && shape !== 'words')}>
              {editor[1]}
            </button>
            {editable && (
              <button
                className="cancel-edit"
                type="button"
                disabled={busy}
                onClick={() => {
                  set(undefined);
                  setLink(undefined);
                  read();
                }}
              >
                Cancel
              </button>
            )}
            <small>Ctrl or ⌘ + Enter</small>
          </div>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
