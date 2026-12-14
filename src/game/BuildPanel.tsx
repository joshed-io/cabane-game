import { useEffect, useRef, useState } from 'react';
import { kinds } from '../../shared/kinds.mjs';
import { explain } from '../account/api';
import type { Widget } from '../world/schema';
import { fits } from '../world/build';
import { take } from './Carry';
import { useGameContext } from './context';
import { game, useGame } from './store';

const names = Object.keys(kinds);
const shapes = [...new Set(names.map((n) => kinds[n]!.shape))];
const close = () => game.set({ catalogue: false });

export function Catalogue() {
  const open = useGame((s) => s.catalogue);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) panel.current?.focus();
  }, [open]);
  if (!open) return null;
  return (
    <div className="veil" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="panel" role="dialog" aria-modal="true" aria-label="Catalogue" tabIndex={-1} ref={panel}>
        <header className="panel-head">
          <div>
            <span className="panel-room">Build</span>
            <h2>Catalogue</h2>
          </div>
          <button onClick={close}>Esc Close</button>
        </header>
        <div className="panel-body">
          <p>Choose a piece, then aim and press E to place it. G cancels.</p>
          {shapes.map((shape) => (
            <section key={shape ?? 'decor'}>
              <h3 className="panel-room">{shape ?? 'Furniture, decor & time'}</h3>
              <div className="pieces">
                {names
                  .filter((n) => kinds[n]!.shape === shape)
                  .map((n) => (
                    <button key={n} onClick={() => take(n)}>
                      {n}
                      <small>{kinds[n]!.surfaces.includes('floor') ? 'floor' : 'wall'}</small>
                    </button>
                  ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Arrange({ widget: w, zone }: { widget: Widget; zone: number }) {
  const { layout, source } = useGameContext();
  const [mode, set] = useState<'look' | 'delete'>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  async function save(kind?: string) {
    if (busy) return;
    wait(true);
    fail('');
    try {
      if (kind) await source.write('update_thing', { id: w.id, kind });
      else await source.write('delete_thing', { id: w.id });
      if (game.get().open?.id === w.id) game.set({ open: null });
    } catch (e) {
      fail(explain(e));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="arrange">
      {mode === 'delete' ? (
        <>
          <p>
            Delete <b>{w.label}</b> and everything on it? This cannot be undone.
          </p>
          <button disabled={busy} onClick={() => set(undefined)}>
            Keep it
          </button>
          <button className="remove" disabled={busy} onClick={() => save()}>
            Confirm delete
          </button>
        </>
      ) : (
        <>
          <button disabled={busy} onClick={() => take(w.kind, w)}>
            Move
          </button>
          <button disabled={busy} onClick={() => set(mode ? undefined : 'look')}>
            Change look
          </button>
          <button disabled={busy} onClick={() => set('delete')}>
            Delete…
          </button>
          {mode === 'look' && (
            <>
              <p>Keep the content and position. Only looks that fit here are available.</p>
              <div className="pieces">
                {names
                  .filter((n) => kinds[n]!.shape === w.shape)
                  .map((n) => (
                    <button
                      key={n}
                      disabled={busy || n === w.kind || !fits(layout.frames[zone]!, n, w.place, w.id)}
                      onClick={() => save(n)}
                    >
                      {n}
                      {n === w.kind ? ' ✓' : ''}
                    </button>
                  ))}
              </div>
            </>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

export function CarryHint() {
  const { hand, reason, saving, issue } = useGame((s) => s);
  if (!hand) return null;
  const floor = kinds[hand.kind]!.surfaces.includes('floor');
  return (
    <>
      <div className="prompt-line carry" data-invalid={!!reason}>
        <b>{hand.kind}</b> · {Math.round(hand.size * 100)}% {floor && ' · ' + hand.turn * 90 + '°'} ·{' '}
        {saving ? 'Saving…' : reason || 'E Place'}
        {issue && <div role="alert">{issue}</div>}
      </div>
      <div className="hint">+ / − size · {floor && 'R turn · '}G cancel · Q mouse · 10 cm snap</div>
    </>
  );
}
