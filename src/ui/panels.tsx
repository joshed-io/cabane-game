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

function Timer({ id }: { id: string }) {
  const session = useSession(id);
  const owner = { widget: { id, minutes: 5 } };
  return (
    <>
      <div className="reading">
        <span>{session ? (session.since ? 'Time left' : 'Paused') : 'Five minutes'}</span>
        <strong role="timer">{session ? clock(left(session)) : '5:00'}</strong>
      </div>
      <div className="row">
        <button className="primary" onClick={() => (session?.since ? timer.pause(id) : timer.start(owner))}>
          {session?.since ? 'Pause' : 'Start'}
        </button>
        <button onClick={() => timer.stop(owner)}>Reset</button>
      </div>
    </>
  );
}
function Link({ url }: { url?: string }) {
  return url && /^https:\/\//i.test(url) ? (
    <a href={url} target="_blank" rel="noreferrer">
      Open link ↗
    </a>
  ) : null;
}
export function Panel({ widget: w }: { widget: Widget }) {
  const { source } = useGameContext();
  const [draft, set] = useState<string>();
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);
  const { id, shape } = w;
  const editable = shape === 'words' || shape === 'question';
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
      number: null,
      pictures: null,
      series: null,
    }[shape];
  const text = draft ?? (shape === 'words' ? c.text : shape === 'question' ? c.answer : '') ?? '';
  function submit() {
    if (shape === 'words') return write('set_content', { content: { ...c, text } });
    if (shape === 'question') return answer(text);
    const entry = { id: crypto.randomUUID(), text };
    const at = new Date().toISOString();
    if (shape === 'feed') return write('add_lines', { lines: [{ ...entry, at, who: 'player' }] });
    return write('update_items', { items: [shape === 'pages' ? { ...entry, date: at.slice(0, 10) } : entry] });
  }
  return (
    <>
      {w.kind === 'timer' && <Timer id={id} />}
      {w.kind === 'clock' && <Clock />}
      {!shape && !['timer', 'clock'].includes(w.kind) && (
        <p>{w.place.surface === 'floor' ? 'Freestanding' : 'Wall-mounted'} {w.kind} · {Math.round(w.place.size * 100)}% size</p>
      )}
      {shape === 'words' && !editing && (
        <>
          {c.text ? <Markdown text={c.text} /> : <p>Blank {w.kind}</p>}
          <Link url={c.link} />
        </>
      )}
      {shape === 'list' &&
        c.items?.map((i) => (
          <section className="item" key={i.id}>
            <label>
              <input
                aria-disabled={busy}
                type="checkbox"
                checked={!!i.done}
                onChange={() => write('update_items', { items: [{ id: i.id, done: !i.done }] }, true)}
              />
              <span>{i.text}</span>
            </label>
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
          <Markdown text={c.prompt ?? ''} />
          {c.cards?.map((card) => (
            <details className="card" key={card.id}>
              <summary>{card.front}</summary>
              <div>{card.back}</div>
            </details>
          ))}
          {!editing && c.options?.map((o) => (
            <button key={o.id} aria-pressed={c.answer === o.id} aria-disabled={busy} onClick={() => answer(o.id)}>
              {c.answer === o.id ? '✓ ' : ''}
              {o.text}
            </button>
          ))}
          {!editing && c.answer && !c.options?.some((o) => o.id === c.answer) && <Markdown text={c.answer} />}
        </>
      )}
      {!w.content && shape && shape !== 'words' && !editing && <p>Nothing here yet.</p>}
      {editable && !editing && (
        <button className="edit-start" ref={editButton} onClick={() => {
          edit(true);
          requestAnimationFrame(() => field.current?.focus());
        }}>
          {shape === 'words' ? 'Edit' : c.answer ? 'Edit answer' : 'Answer'}
        </button>
      )}
      {editor && (!editable || editing) && (
        <form
          className="editor"
          onReset={editable ? (e) => {
            e.preventDefault();
            if (!busy) read();
          } : undefined}
          onSubmit={(e) => {
            e.preventDefault();
            if (draft !== undefined && (text.trim() || shape === 'words')) void submit();
          }}
        >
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
          <div className="row">
            <button className="primary" disabled={busy || draft === undefined || (!text.trim() && shape !== 'words')}>
              {editor[1]}
            </button>
            {editable && <button className="cancel-edit" type="button" disabled={busy} onClick={() => {
              set(undefined);
              read();
            }}>Cancel</button>}
            <small>Ctrl or ⌘ + Enter</small>
          </div>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
