import { useCallback, useEffect, useRef, useState } from 'react';
import { go, here, leave, resolveGame, type Place } from './address';
import { explain, fetchServerConfig, listGames, me, type GameRecord, type ServerConfig, type User } from './account/api';
import { startFrom, useSaving } from './account/resume';
import { Games, PICTURES, SignIn } from './account/Start';
import { Game, isPixelMode, type PixelMode } from './game/Game';
import { CabaneSource } from './source/cabane';
import { DemoSource } from './source/demo';
import type { Source } from './source/types';
import { defaultSettings, forgetOldToken, loadSettings, saveSettings, type Settings } from './settings';
import { showroomLevel } from './widgets/showroom';
import { settle } from './widgets/visit';
import { stressLevel } from './widgets/stress';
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

export function App() {
  const [phase, setPhase] = useState<Phase>({ name: 'setup' });
  const [settings, setSettings] = useState<Settings>(loadSettings);
  // Not asked yet (undefined), not answering (null), or what the server offers.
  const [config, setConfig] = useState<ServerConfig | null | undefined>(undefined);
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [games, setGames] = useState<GameRecord[] | null>(null);
  // The place on screen, as the address says it. On the start screen it says which form is open.
  const [place, setPlace] = useState<Place>(here);
  // A game link that can't be followed yet (signed out) or at all (not this account's), in words.
  const [notice, setNotice] = useState<string | null>(null);
  const params = useRef(new URLSearchParams(window.location.search));
  const userRef = useRef(user);
  userRef.current = user;
  const playingGame = useRef(false);
  const saveRef = useRef<() => void>(() => {});
  // Each move bumps this; a load that finishes after a later move is dropped.
  const seq = useRef(0);

  /** Shows a start-screen place and writes it. */
  const show = useCallback((p: Place, how: 'replace' | 'leave' = 'replace') => {
    seq.current++;
    setPlace(p);
    setPhase((ph) => (ph.name === 'setup' ? ph : { name: 'setup' }));
    if (how === 'leave') leave();
    else go(p);
  }, []);

  /** Loads a place one walks into, then shows it and writes it; a failure lands on the start screen and says why. */
  const walkInto = useCallback(async (p: Place, label: string, open: () => Promise<Playing>, how: 'push' | 'replace') => {
    const mine = ++seq.current;
    setNotice(null);
    setPhase({ name: 'loading', label });
    try {
      const next = await open();
      if (mine !== seq.current) return;
      playingGame.current = !!next.game;
      setPlace(p);
      go(p, how);
      setPhase(next);
    } catch (e) {
      if (mine !== seq.current) return;
      setPlace({ at: 'start' });
      go({ at: 'start' });
      setPhase({ name: 'setup', error: explain(e) });
    }
  }, []);

  const refreshGames = useCallback(async (): Promise<GameRecord[] | null> => {
    try {
      const all = await listGames();
      setGames(all);
      return all;
    } catch (e) {
      setPhase({ name: 'setup', error: explain(e) });
      return null;
    }
  }, []);

  /**
   * Goes to a place: the one move every button, reload and Back goes through.
   * `push` when walking in from the start screen; `leave` when leaving to it.
   */
  const navigate = useCallback(
    async (p: Place, how: 'push' | 'replace' | 'leave' = 'replace') => {
      // Leaving a game keeps where it was left. The player is still standing there now.
      const left = playingGame.current;
      if (left) {
        saveRef.current();
        playingGame.current = false;
        void refreshGames();
      }
      if (p.at === 'demo') {
        return walkInto(p, 'Opening the demo cabin…', async () => {
          const source = await DemoSource.load();
          return { name: 'playing', source, world: await loadWorld(source), game: null };
        }, how === 'push' ? 'push' : 'replace');
      }
      // The widget library: one room per widget, built from the widget folders, on the demo's files. No account.
      if (p.at === 'library') {
        return walkInto(p, 'Opening the widget library…', async () => {
          const source = (await DemoSource.load()).withFiles('Widget library', { [DEFAULTS.worldPath]: showroomLevel() });
          return { name: 'playing', source, world: await loadWorld(source), game: null };
        }, how === 'push' ? 'push' : 'replace');
      }
      // The stress cabin: a big made-up level, for measuring. No account.
      if (p.at === 'stress') {
        return walkInto(p, 'Opening the stress cabin…', async () => {
          const source = (await DemoSource.load()).withFiles('Stress cabin', { [DEFAULTS.worldPath]: stressLevel() });
          return { name: 'playing', source, world: await loadWorld(source), game: null };
        }, how === 'push' ? 'push' : 'replace');
      }
      const mine = ++seq.current;
      if (p.at === 'game' || p.at === 'settings') {
        const who = userRef.current;
        // The list is read again, so a game entered with Forward opens where it was just left.
        const all = who ? await refreshGames() : [];
        if (mine !== seq.current || !all) return;
        const found = resolveGame(p.id, who ?? null, all);
        if (!found.ok) {
          // The address keeps the link, so signing in with the right account follows it.
          setNotice(found.message);
          setPlace(p);
          go(p);
          setPhase((ph) => (ph.name === 'setup' && !ph.error ? ph : { name: 'setup' }));
          return;
        }
        setNotice(null);
        if (p.at === 'settings') return show(p);
        const g = found.game;
        return walkInto(p, `Reading ${g.workspace.name}…`, async () => {
          const source = new CabaneSource(g.workspace, g.id);
          return { name: 'playing', source, world: await loadWorld(source, { worldPath: g.levelPath }), game: g };
        }, how === 'push' ? 'push' : 'replace');
      }
      const back = how === 'leave' ? 'leave' : 'replace';
      // The start screen lists the games, so signed in it reads them: after signing in, and on a reload.
      if (userRef.current && !left) void refreshGames();
      // Making an account is for the signed out; signed in, that link is the start screen.
      if (p.at === 'signup' && userRef.current) return show({ at: 'start' }, back);
      // A new game needs an account: signed out, the form opens once signed in.
      setNotice(p.at === 'new' && userRef.current === null ? 'Sign in, and the form for a new game opens.' : null);
      show(p, back);
    },
    [refreshGames, show, walkInto],
  );

  // On load: learn what the server offers and who is signed in, then follow the address.
  useEffect(() => {
    forgetOldToken();
    let alive = true;
    (async () => {
      const asked = here();
      // The demo and the library walk straight in; the server is still asked, so leaving lands on a working start screen.
      if (asked.at === 'demo' || asked.at === 'library' || asked.at === 'stress') void navigate(asked);
      else if (asked.at === 'game') setPhase({ name: 'loading', label: 'Opening your game…' });
      let cfg: ServerConfig | null = null;
      try {
        cfg = await fetchServerConfig();
      } catch {
        /* no server: the demo still works */
      }
      if (!alive) return;
      setConfig(cfg);
      let who: User | null = null;
      if (cfg?.accounts) {
        try {
          who = await me();
        } catch (e) {
          if (alive) setPhase({ name: 'setup', error: explain(e) });
          return;
        }
      }
      if (!alive) return;
      userRef.current = who;
      setUser(who);
      if (asked.at !== 'demo' && asked.at !== 'library' && asked.at !== 'stress') await navigate(asked);
      else if (who) void refreshGames();
    })();
    return () => {
      alive = false;
    };
  }, [navigate, refreshGames]);

  // Back and Forward: the address changed under the page, so go where it says now, writing nothing new.
  useEffect(() => {
    const moved = () => void navigate(here());
    window.addEventListener('popstate', moved);
    return () => window.removeEventListener('popstate', moved);
  }, [navigate]);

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
        // What this visit changed before this read began is in what was read: it stops being counted on top of it.
        settle(readAt);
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
  saveRef.current = saveNow;

  if (phase.name === 'playing') {
    const { game } = phase;
    return (
      <Game
        source={phase.source}
        world={phase.world}
        pixels={pixelsFrom(params.current.get('pixels'), game ? chosenPixels : settings.pixels)}
        steady={params.current.has('steady')}
        start={startFrom(game?.state ?? null)}
        onExit={() => void navigate({ at: 'start' }, 'leave')}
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
          {notice && (
            <div className="notice">
              <p className="error">{notice}</p>
              <button className="link" onClick={() => void navigate({ at: 'start' })}>
                {user ? 'Back to my games' : 'Never mind'}
              </button>
            </div>
          )}
          {config === undefined && <p className="muted">Looking for the game's server…</p>}
          {config === null && <p className="error">The game's server isn't answering, so only the demo is available.</p>}
          {config && !config.accounts && <p className="error">Accounts aren't available on this server, so only the demo is.</p>}
          {config?.accounts && user === null && (
            <>
              <p className="muted">
                Sign in to walk your own workspaces. Each game is one workspace and one Cabane token, kept with your account and picked up where you left it, on any device.
              </p>
              <SignIn
                mode={place.at === 'signup' ? 'signup' : 'signin'}
                onMode={(m) => {
                  // Changing form drops a waiting link from the address, so its notice goes with it.
                  setNotice(null);
                  show(m === 'signup' ? { at: 'signup' } : { at: 'start' });
                }}
                onSignedIn={(who) => {
                  userRef.current = who;
                  setUser(who);
                  setGames(null);
                  setPhase({ name: 'setup' });
                  // A link that waited for signing in is followed now; the sign-up form gives way to the start screen.
                  void navigate(place.at === 'signup' ? { at: 'start' } : here());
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
              editing={place.at === 'settings' ? place.id : null}
              adding={place.at === 'new'}
              onEdit={(id) => show(id ? { at: 'settings', id } : { at: 'start' })}
              onAdding={(on) => show(on ? { at: 'new' } : { at: 'start' })}
              onContinue={(g) => void navigate({ at: 'game', id: g.id }, 'push')}
              onChanged={() => void refreshGames()}
              onSignedOut={() => {
                userRef.current = null;
                setUser(null);
                setGames(null);
                // A link to a game stays, to be followed by whoever signs in next.
                void navigate(place.at === 'game' || place.at === 'settings' ? place : { at: 'start' });
              }}
            />
          )}
          {phase.error && <p className="error">{phase.error}</p>}
        </section>

        <section>
          <h2>Or look around first</h2>
          <p className="muted">A small made-up workspace with one of everything the game can draw. No account, nothing saved.</p>
          <button onClick={() => void navigate({ at: 'demo' }, 'push')}>Walk the demo cabin</button>
        </section>

        <section>
          <h2>Widget library</h2>
          <p className="muted">Every widget a level can use, one room each: the widget, its name, and a card with its fields and a sample to copy. No account.</p>
          <button onClick={() => void navigate({ at: 'library' }, 'push')}>Open the widget library</button>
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
