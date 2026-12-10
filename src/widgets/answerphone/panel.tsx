import { useMemo, useState } from 'react';
import { HEARD, heardThisVisit, type AnswerphoneBody, type Recording } from './fields';
import { CabaneLink, Messages, SavedNote, cabaneLink, useGameContext, useResults, useVisitRows, when, type PanelProps } from '../../ui/kit';

const name = (c: Recording, i: number) => c.title ?? `Conversation ${i + 1}`;

export default function AnswerphonePanel({ widget }: PanelProps<AnswerphoneBody>) {
  const { source } = useGameContext();
  const { record, flush, saved } = useResults(widget);
  const [open, setOpen] = useState<string | null>(null);
  // This visit's `heard` lines, this panel's included: what was played is no longer new, here or when the panel opens again.
  const mine = useVisitRows(widget, source);
  const { conversations } = useMemo(() => heardThisVisit(widget, mine), [widget, mine]);
  // Newest first; one never written in goes last.
  const list = conversations.map((c, i) => ({ c, name: name(c, i) })).sort((a, b) => (b.c.last ?? '').localeCompare(a.c.last ?? ''));
  const fresh = (c: Recording) => !!c.fresh;

  const play = (c: Recording) => {
    // Playing something new is what makes it heard: one line, written when the panel closes.
    if (fresh(c)) record(c.id, HEARD);
    setOpen(c.id);
  };

  const playing = list.find((x) => x.c.id === open);
  if (playing) {
    return (
      <>
        <button
          className="back"
          onClick={() => {
            setOpen(null);
            void flush();
          }}
        >
          ← All conversations
        </button>
        <h3>{playing.name}</h3>
        <Messages conversationId={playing.c.id} />
        <CabaneLink to={cabaneLink(source, { conversation: playing.c.id })}>Open the conversation in Cabane</CabaneLink>
      </>
    );
  }
  const left = list.filter((x) => fresh(x.c)).length;
  return (
    <>
      <p className="muted">{left ? `${left} with something new.` : 'Nothing new.'} What you play here counts at once; new messages are counted when the cabin loads, every two minutes.</p>
      <ul className="rows">
        {list.map(({ c, name }) => (
          <li key={c.id}>
            <button onClick={() => play(c)}>
              <span className="row-title">
                {fresh(c) ? '● ' : ''}
                {name}
              </span>
              <span className="row-meta">{c.last ? `${when(c.last)}${c.by ? ` · ${c.by}` : ''}${fresh(c) ? ' · new' : ''}` : 'Nothing to play'}</span>
              {c.preview && <span className="row-text">{c.preview}</span>}
            </button>
          </li>
        ))}
      </ul>
      <SavedNote widget={widget} saved={saved} />
    </>
  );
}
