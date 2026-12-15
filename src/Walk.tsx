import { useEffect, useMemo, useState } from 'react';
import { operation, explain } from './account/api';
import { startFrom, useSaving } from './account/resume';
import { Game, isPixelMode } from './game/Game';
import { loadSettings } from './settings';
import type { Source } from './source/types';
import { project, type Snapshot } from './world/schema';
import { sampleWorld, sampleEdit } from './world/samples';
import { follow, snapshot } from './world/live';

export default function Walk({ id, sample }: { id?: string; sample?: string }) {
  const [data, set] = useState<Snapshot | undefined>(() => (sample ? sampleWorld(sample) : undefined));
  const [error, fail] = useState('');
  const source = useMemo<Source>(
    () => ({
      id: id ?? sample!,
      async imageBlob(path) {
        const r = await fetch(path);
        if (!r.ok) throw Error('Image unavailable');
        return r.blob();
      },
      async write(name, args) {
        if (!id) {
          set((s) => sampleEdit(s!, name, args));
          return;
        }
        await operation(id, name, args);
        window.dispatchEvent(new Event('edited'));
      },
    }),
    [id, sample],
  );
  useEffect(() => {
    if (!id) return;
    let alive = true,
      busy = false,
      pending = false,
      current: Snapshot | undefined;
    async function tick() {
      if (!alive || document.hidden) return;
      if (busy) {
        pending = true;
        return;
      }
      busy = true;
      try {
        current = current ? await follow(current) : await snapshot(id!);
        if (alive) {
          set(current);
          fail('');
        }
      } catch (e) {
        if (alive) fail(explain(e));
      } finally {
        busy = false;
        if (pending) {
          pending = false;
          void tick();
        }
      }
    }
    const timer = setInterval(tick, 2000);
    window.addEventListener('edited', tick);
    document.addEventListener('visibilitychange', tick);
    void tick();
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener('edited', tick);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [id]);
  const cache = useMemo(() => new WeakMap(), []);
  const world = useMemo(() => (data ? project(data, cache) : null), [data, cache]);
  const params = new URLSearchParams(location.search);
  const asked = params.get('pixels');
  const pixels = data?.settings.pixels || loadSettings().pixels;
  const saved = data?.settings.last_place ?? null;
  const save = useSaving(id ?? null, world, pixels, saved);
  if (!world)
    return (
      <main className="start">
        {error || 'Opening the world…'}
        <a href="/">Worlds</a>
      </main>
    );
  return (
    <>
      <Game
        savedWorldId={id}
        source={source}
        world={world}
        pixels={isPixelMode(asked) ? asked : pixels}
        start={startFrom(saved)}
        steady={params.has('steady')}
        onExit={() => {
          save();
          location.assign('/');
        }}
      />
      {error && (
        <div className="toast" role="alert">
          {error} · Retrying…
        </div>
      )}
    </>
  );
}
