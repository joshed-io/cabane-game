import { Dialog } from '../ui/Dialog';
import { Confirm, Field } from '../ui/controls';
import { useState } from 'react';
import { signLooks, catalogue, kinds, shapeOf } from '../../shared/kinds.mjs';
import { explain } from '../account/api';
import type { Widget } from '../world/schema';
import { fits } from '../world/build';
import { take } from './Carry';
import { useGameContext } from './context';
import { game, useGame } from './store';

const names = catalogue;
const shapes = [...new Set(names.map((n) => kinds[n]!.shape))];
const close = () => game.set({ catalogue: false });

export function Catalogue() {
  const open = useGame((s) => s.catalogue);
  if (!open) return null;
  return <Picker />;
}

function Picker() {
  const [query, search] = useState('');
  const matches = names.filter((name) =>
    (name + (name === 'sign' ? ' poster chalkboard ' + signLooks.join(' ') : '') + ' ' + (kinds[name]!.shape ?? 'decor')).includes(
      query.trim().toLowerCase(),
    ),
  );
  function navigate(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return;
    const buttons = Array.from(e.currentTarget.querySelectorAll('button'));
    const index = buttons.indexOf(e.target as HTMLButtonElement);
    if (!buttons.length) return;
    if (index < 0) {
      if (e.key === 'Enter') buttons[0]!.click();
      else if (e.key === 'ArrowDown') buttons[0]!.focus();
      else return;
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      buttons[index + (e.key === 'ArrowRight' ? 1 : -1)]?.focus();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const current = buttons[index]!;
      const down = e.key === 'ArrowDown';
      const next = (down ? buttons : buttons.reverse()).filter((b) =>
        down ? b.offsetTop > current.offsetTop : b.offsetTop < current.offsetTop,
      );
      const row = next.filter((b) => b.offsetTop === next[0]?.offsetTop);
      const distance = (b: HTMLElement) => Math.abs(b.offsetLeft - current.offsetLeft);
      if (row.length) row.sort((a, b) => distance(a) - distance(b))[0]!.focus();
      else if (!down) e.currentTarget.querySelector('input')?.focus();
    } else return;
    e.preventDefault();
  }
  return (
    <Dialog label="Catalogue" context="Build" title="Catalogue" shortcut="B" onClose={close}>
      <div className="picker" onKeyDown={navigate}>
        <Field
          label="Find a piece"
          value={query}
          onChange={(e) => search(e.target.value)}
          hint="Arrows to browse · Enter to take · G to place · Esc to cancel"
        />
        {!matches.length && <p role="status">No matching pieces.</p>}
        {shapes
          .filter((shape) => matches.some((n) => kinds[n]!.shape === shape))
          .map((shape) => (
            <section key={shape ?? 'decor'}>
              <h3 className="panel-room">{shape ?? 'Furniture, decor & time'}</h3>
              <div className="pieces">
                {matches
                  .filter((n) => kinds[n]!.shape === shape)
                  .map((n) => (
                    <button key={n} onClick={() => take(n)}>
                      {n === 'sign' ? 'Sign' : n}
                      <small>{kinds[n]!.surfaces.includes('floor') ? 'floor' : 'wall'}</small>
                    </button>
                  ))}
              </div>
            </section>
          ))}
      </div>
    </Dialog>
  );
}

export function Arrange({ widget: w, zone }: { widget: Widget; zone: number }) {
  const { layout, source } = useGameContext();
  const [mode, set] = useState<'look'>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const remount = (kind: string) => kinds[w.kind]!.requires && kinds[kind]!.requires && (w.kind === 'calendar') !== (kind === 'calendar');
  async function save(kind?: string, look?: string) {
    if (busy) return;
    wait(true);
    fail('');
    try {
      if (kind)
        await source.write('update_thing', {
          id: w.id,
          kind,
          ...(look ? { look } : {}),
          ...(remount(kind) ? { place: { room: w.place.room, size: w.place.size } } : {}),
        });
      else await source.write('delete_thing', { id: w.id });
      if (game.get().open?.id === w.id) game.set({ open: null });
    } catch (e) {
      fail(explain(e));
    } finally {
      wait(false);
    }
  }
  const actions = (
    <div className="arrange">
      <div className="row">
        <button disabled={busy} onClick={() => set(mode ? undefined : 'look')}>
          Change look
        </button>
        <Confirm action="Delete" cancel="Keep it" disabled={busy} onConfirm={() => save()}>
          Delete <b>{w.label}</b> and everything on it? This cannot be undone.
        </Confirm>
      </div>
      {mode === 'look' && (
        <>
          <p>
            Keep the content.{' '}
            {kinds[w.kind]!.requires && w.shape === 'list'
              ? 'Switching between wall and desk finds a free spot in this room.'
              : 'Only looks that fit here are available.'}
          </p>
          <div className="pieces">
            {names
              .filter((n) => shapeOf(n, w.content) === w.shape)
              .flatMap<{ n: string; look?: string }>((n) =>
                n === 'sign' ? signLooks.map((look) => ({ n, look })) : [{ n, look: undefined }],
              )
              .map(({ n, look }) => {
                const current = n === w.kind && (!look || look === w.look);
                return (
                  <button
                    key={look ?? n}
                    disabled={busy || current || (!remount(n) && !fits(layout.frames[zone]!, n, w.place, w.id))}
                    onClick={() => save(n, look)}
                  >
                    {look ? 'Sign · ' + look : n}
                    {remount(n) ? (n === 'calendar' ? ' (move to desk)' : ' (move to wall)') : ''}
                    {current ? ' ✓' : ''}
                  </button>
                );
              })}
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
  return (
    <details className="arrange-menu">
      <summary className="arrange-toggle">Arrange</summary>
      {actions}
    </details>
  );
}

export function CarryHint() {
  const { hand, reason, saving, issue } = useGame((s) => s);
  if (!hand) return null;
  const floor = kinds[hand.kind]!.surfaces.includes('floor');
  return (
    <>
      <div className="carry" data-invalid={!!reason || !!issue}>
        <b>{hand.kind}</b> · {Math.round(hand.size * 100)}% {floor && ' · ' + hand.turn * 90 + '°'} ·{' '}
        {saving ? 'Saving…' : reason || (issue ? 'G Retry' : 'G Place')} · Esc cancel
        {issue && <div role="alert">{issue}</div>}
      </div>
      <div className="hint">+ / − size · {floor && 'R turn · '}Q mouse · 10 cm snap</div>
    </>
  );
}
