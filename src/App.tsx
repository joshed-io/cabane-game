import { useCallback, useEffect, useRef, useState } from 'react';
import { explain, fetchServerConfig, listGames, me, type GameRecord, type ServerConfig, type User } from './account/api';
import { startFrom, useSaving } from './account/resume';
import { Games, PICTURES, SignIn } from './account/Start';
import { Game, isPixelMode, type PixelMode } from './game/Game';
import { CabaneSource } from './source/cabane';
import { DemoSource } from './source/demo';
import type { Source } from './source/types';
import { defaultSettings, forgetOldToken, loadSettings, saveSettings, type Settings } from './settings';
import { showroomLevel } from './widgets/showroom';
import { DEFAULTS, fingerprint, levelStamp, loadWorld } from './world/load';
import type { World } from './world/schema';

/**
 * A running game looks at its level files every few seconds, which costs one
 * small request, and reads the whole world again as soon as one of them has
 * changed. Now and then it reads the whole world anyway, for what no level file
 * says: a new image in a gallery's folder, mail.
 */
const WATCH_MS = 15_000;
const REFRESH_MS = 120_000;

type Playing = { name: 'playing'; source: Source; world: World; game: GameRecord | null };
type Phase = { name: 'setup'; error?: string } | { name: 'loading'; label: string } | Playing;

/** The picture the address asks for, else the one given, else the default. */
function pixelsFrom(asked: string | null, kept: unknown): PixelMode {
  return isPixelMode(asked) ? asked : isPixelMode(kept) ? kept : defaultSettings.pixels;
}

/** Puts `?game=` in the address while a game is played, so a reload walks back in. */
function addressFor(game: GameRecord | null): void {
  const url = new URL(window.location.href);
  if (game) url.searchParams.set('game', game.id);
  else url.searchParams.delete('game');
  window.history.replaceState(null, '', url);
}

export function App() {
  const [phase, setPhase] = useState<Phase>({ name: 'setup' });
  const [settings, setSettings] = useState<Settings>(loadSettings);
  // Not asked yet (undefined), not answering (null), or what the server offers.
  const [config, setConfig] = useState<ServerConfig | null | undefined>(undefined);
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [games, setGames] = useState<GameRecord[] | null>(null);
  const params = useRef(new URLSearchParams(window.location.search));

  const enterDemo = useCallback(async () => {
    setPhase({ name: 'loading', label: 'Opening the demo cabin…' });
    try {
      const source = await DemoSource.load();
      setPhase({ name: 'playing', source, world: await loadWorld(source), game: null });
    } catch (e) {
      setPhase({ name: 'setup', error: explain(e) });
    }
  }, []);

  // The widget library: one room per widget, built from the widget folders, on the demo's files. No account.
  const enterLibrary = useCallback(async () => {
    setPhase({ name: 'loading', label: 'Opening the widget library…' });
    try {
      const source = (await DemoSource.load()).withFiles('Widget library', { [DEFAULTS.worldPath]: showroomLevel() });
      setPhase({ name: 'playing', source, world: await loadWorld(source), game: null });
    } catch (e) {
      setPhase({ name: 'setup', error: explain(e) });
    }
  }, []);

  const enter = useCallback(async (game: GameRecord) => {
    setPhase({ name: 'loading', label: `Reading ${game.workspace.name}…` });
    try {
      const source = new CabaneSource(game.workspace, game.id);
      const world = await loadWorld(source, { worldPath: game.levelPath });
      addressFor(game);
      setPhase({ name: 'playing', source, world, game });
    } catch (e) {
      setPhase({ name: 'setup', error: explain(e) });
    }
  }, []);

  const refreshGames = useCallback(async () => {
    try {
      setGames(await listGames());
    } catch (e) {
      setPhase({ name: 'setup', error: explain(e) });
    }
  }, []);

  // On load: learn what the server offers and who is signed in, then follow the address if it says where to go.
  useEffect(() => {
    forgetOldToken();
    let alive = true;
    (async () => {
      const p = params.current;
      // A demo link walks straight in, and the server is still asked: leaving the demo lands on the start screen.
      const demo = p.has('demo') || p.has('library');
      if (p.has('library')) void enterLibrary();
      else if (demo) void enterDemo();
      let cfg: ServerConfig | null = null;
      try {
        cfg = await fetchServerConfig();
      } catch {
        /* no server: the demo still works */
      }
      if (!alive) return;
      setConfig(cfg);
      if (!cfg?.accounts) return setUser(null);
      try {
        const who = await me();
        if (!alive) return;
        setUser(who);
        if (!who) return;
        const all = await listGames();
        if (!alive) return;
        setGames(all);
        const asked = all.find((g) => g.id === p.get('game'));
        if (asked && !demo) await enter(asked);
      } catch (e) {
        if (alive) setPhase({ name: 'setup', error: explain(e) });
      }
    })();
    return () => {
      alive = false;
    };
  }, [enter, enterDemo, enterLibrary]);

  // While playing a real Cabane: watch the level files, and redraw when the world they describe has changed.
  const playing = phase.name === 'playing' ? phase : null;
  const levelPath = playing?.game?.levelPath;
  useEffect(() => {
    if (!playing?.game || !levelPath) return;
    const { source } = playing;
    let current = fingerprint(playing.world);
    let sources = playing.world.sources;
    let stamp: string | null = null;
    let readAt = Date.now();
    let busy = false;
    const tick = async () => {
      if (document.hidden || busy) return;
      busy = true;
      try {
        const now = await levelStamp(source, sources);
        // The first look only notes how the files stand.
        const edited = stamp !== null && now !== stamp;
        stamp = now;
        if (!edited && Date.now() - readAt < REFRESH_MS) return;
        readAt = Date.now();
        const world = await loadWorld(source, { worldPath: levelPath });
        sources = world.sources;
        const next = fingerprint(world);
        if (next !== current) {
          current = next;
          setPhase((ph) => (ph.name === 'playing' && ph.source === source ? { ...ph, world } : ph));
        }
      } catch (e) {
        console.warn('Refresh failed; keeping the world as it was.', e);
      } finally {
        busy = false;
      }
    };
    const timer = window.setInterval(() => void tick(), WATCH_MS);
    // Coming back to the tab looks at once instead of waiting out the interval.
    const seen = () => void (document.hidden || tick());
    document.addEventListener('visibilitychange', seen);
    void tick();
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', seen);
    };
    // The world itself is left out on purpose: a refresh must not restart its own timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing?.source, levelPath]);

  // While playing a game of one's own: keep where it was left.
  const chosenPixels = playing?.game ? (playing.game.state?.pixels ?? settings.pixels) : undefined;
  const saveNow = useSaving(playing?.game?.id ?? null, playing?.world ?? null, chosenPixels, playing?.game?.state ?? null);

  if (phase.name === 'playing') {
    const { game } = phase;
    return (
      <Game
        source={phase.source}
        world={phase.world}
        pixels={pixelsFrom(params.current.get('pixels'), game ? chosenPixels : settings.pixels)}
        steady={params.current.has('steady')}
        start={startFrom(game?.state ?? null)}
        onExit={() => {
          saveNow();
          addressFor(null);
          setPhase({ name: 'setup' });
          if (game) void refreshGames();
        }}
      />
    );
  }
  if (phase.name === 'loading') {
    return (
      <main className="start">
        <div className="start-card">
          <h1>Walkable Cabane</h1>
          <p className="muted">{phase.label}</p>
        </div>
      </main>
    );
  }
  return (
    <main className="start">
      <div className="start-card">
        <h1>Walkable Cabane</h1>
        <p className="tagline">Walk through a Cabane workspace: its rooms, and whatever its level puts in them.</p>

        <section>
          <h2>Your games</h2>
          {config === undefined && <p className="muted">Looking for the game's server…</p>}
          {config === null && <p className="error">The game's server isn't answering, so only the demo is available.</p>}
          {config && !config.accounts && <p className="error">Accounts aren't available on this server, so only the demo is.</p>}
          {config?.accounts && user === null && (
            <>
              <p className="muted">
                Sign in to walk your own workspaces. Each game is one workspace and one Cabane token, kept with your account and picked up where you left it, on any device.
              </p>
              <SignIn
                onSignedIn={(who) => {
                  setUser(who);
                  setGames(null);
                  setPhase({ name: 'setup' });
                  void refreshGames();
                }}
              />
            </>
          )}
          {config?.accounts && user && (
            <Games
              config={config}
              user={user}
              games={games}
              pixels={settings.pixels}
              onContinue={(g) => void enter(g)}
              onChanged={() => void refreshGames()}
              onSignedOut={() => {
                setUser(null);
                setGames(null);
                setPhase({ name: 'setup' });
              }}
            />
          )}
          {phase.error && <p className="error">{phase.error}</p>}
        </section>

        <section>
          <h2>Or look around first</h2>
          <p className="muted">A small made-up workspace with one of everything the game can draw. No account, nothing saved.</p>
          <button onClick={() => void enterDemo()}>Walk the demo cabin</button>
        </section>

        <section>
          <h2>Widget library</h2>
          <p className="muted">Every widget a level can use, one room each: the widget, its name, and a card with its fields and a sample to copy. No account.</p>
          <button onClick={() => void enterLibrary()}>Open the widget library</button>
        </section>

        <section>
          <h2>Picture</h2>
          <label>
            How the demo is drawn, and a new game at first. Each game keeps its own, in its settings.
            <select
              value={settings.pixels}
              onChange={(e) => {
                const next = { pixels: e.target.value as PixelMode, pixelsChosen: true };
                setSettings(next);
                saveSettings(next);
              }}
            >
              {PICTURES.map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </section>
      </div>
    </main>
  );
}
