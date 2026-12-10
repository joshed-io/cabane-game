import { useCallback, useEffect, useState } from 'react';
import type { FlashcardsBody } from './fields';
import { SavedNote, WorkspaceImage, useResults, type PanelProps } from '../../ui/kit';

export default function FlashcardsPanel({ widget }: PanelProps<FlashcardsBody>) {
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
