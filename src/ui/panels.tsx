import { useState } from 'react';
import { explain } from '../account/api';
import { useGameContext } from '../game/context';
import { imageUrl, type Widget } from '../world/schema';
import { clock } from '../widgets/timer/fields';
import { timer, left, useSession } from '../widgets/timer/session';
import { Markdown } from './Markdown';

function Timer({ id }: { id: string }) {
  const session = useSession(id);
  const owner = { widget: { id, minutes: 5 } };
  return (
    <>
      <h2>{session ? clock(left(session)) : '5:00'}</h2>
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
  const c = w.content ?? {};
  async function write(name: string, args: object) {
    if (busy) return;
    wait(true);
    fail('');
    try {
      await source.write(name, { id, ...args });
      set(undefined);
    } catch (e) {
      fail(explain(e));
    } finally {
      wait(false);
    }
  }
  const answer = (value: string) => write('set_content', { content: { ...c, prompt: c.prompt ?? '', answer: value } });
  const edit = shape === 'words' || shape === 'question' || shape === 'pages' || shape === 'feed' || shape === 'list';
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
      {w.kind === 'clock' && <p>{new Date().toLocaleString()}</p>}
      {shape === 'words' && (
        <>
          <Markdown text={c.text ?? ''} />
          <Link url={c.link} />
        </>
      )}
      {shape === 'list' &&
        c.items?.map((i) => (
          <section key={i.id}>
            <label>
              <input
                disabled={busy}
                type="checkbox"
                checked={!!i.done}
                onChange={() => write('update_items', { items: [{ id: i.id, done: !i.done }] })}
              />{' '}
              {i.text}
            </label>
            {i.detail && <Markdown text={i.detail} />}
            <Link url={i.link} />
          </section>
        ))}
      {shape === 'number' && (
        <h2>
          {c.label} {c.value}
          {c.max !== undefined ? ' / ' + c.max : ''} {c.unit}
        </h2>
      )}
      {shape === 'series' && (
        <>
          <h3>{c.label}</h3>
          {c.points?.map((p, i) => (
            <p key={i}>
              {p.t} · {p.label} <b>{p.v}</b>
            </p>
          ))}
        </>
      )}
      {shape === 'pictures' &&
        c.pictures?.map((p, i) => (
          <figure key={i}>
            <img loading="lazy" referrerPolicy="no-referrer" src={imageUrl(source.id, p)} alt={p.caption ?? ''} />
            <figcaption>{p.caption}</figcaption>
          </figure>
        ))}
      {(c.pages ?? c.lines)?.map((p) => (
        <article key={p.id}>
          <h3>
            {p.title ?? p.who} {p.date ?? p.at}
          </h3>
          <Markdown text={p.text} />
        </article>
      ))}
      {shape === 'question' && (
        <>
          <Markdown text={c.prompt ?? ''} />
          {c.cards?.map((card) => (
            <details key={card.id}>
              <summary>{card.front}</summary>
              {card.back}
            </details>
          ))}
          {c.options?.map((o) => (
            <button key={o.id} aria-pressed={c.answer === o.id} disabled={busy} onClick={() => answer(o.id)}>
              {c.answer === o.id ? '✓ ' : ''}
              {o.text}
            </button>
          ))}
          {c.answer && <p>Answer · {c.options?.find((o) => o.id === c.answer)?.text ?? c.answer}</p>}
        </>
      )}
      {!w.content && shape && <p>Nothing here yet.</p>}
      {edit && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <textarea aria-label="Text" disabled={busy} maxLength={32000} value={text} onChange={(e) => set(e.target.value)} />
          <button className="primary" disabled={busy || draft === undefined || (!text.trim() && shape !== 'words')}>
            {shape === 'question'
              ? 'Answer'
              : shape === 'words'
                ? 'Save text'
                : shape === 'pages'
                  ? 'Add page'
                  : shape === 'list'
                    ? 'Add item'
                    : 'Add line'}
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
