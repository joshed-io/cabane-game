import { useCallback, useEffect, useRef, useState } from 'react';
import { Game, isPixelMode, type PixelMode } from './game/Game';
import { CabaneSource, HttpError, fetchServerConfig, listWorkspaces, type ServerConfig } from './source/cabane';
import { DemoSource } from './source/demo';
import type { Source, WorkspaceInfo } from './source/types';
import { defaultSettings, forgetToken, loadSettings, loadToken, saveSettings, saveToken, type Settings } from './settings';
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

type Phase = { name: 'setup'; error?: string } | { name: 'loading'; label: string } | { name: 'playing'; source: Source; world: World; refresh: boolean };

function explain(e: unknown): string {
  if (e instanceof HttpError && e.status === 401) return "Cabane didn't accept that token. Check it's a personal access token that hasn't expired or been revoked.";
  if (e instanceof HttpError && e.status === 404) return "That workspace wasn't found for this token.";
  return e instanceof Error ? e.message : String(e);
}

/** The picture the address asks for, else the one remembered, else the default. */
function pixelsFrom(asked: string | null, kept: unknown): PixelMode {
  return isPixelMode(asked) ? asked : isPixelMode(kept) ? kept : defaultSettings.pixels;
}

export function App() {
  const [phase, setPhase] = useState<Phase>({ name: 'setup' });
  const [settings, setSettings] = useState<Settings>(loadSettings);
  // Not asked yet (undefined), not answering (null), or what the server offers.
  const [config, setConfig] = useState<ServerConfig | null | undefined>(undefined);
  const params = useRef(new URLSearchParams(window.location.search));

  const enterDemo = useCallback(async () => {
    setPhase({ name: 'loading', label: 'Opening the demo cabin…' });
    try {
      const source = await DemoSource.load();
      setPhase({ name: 'playing', source, world: await loadWorld(source), refresh: false });
    } catch (e) {
      setPhase({ name: 'setup', error: explain(e) });
    }
  }, []);

  // The widget library: one room per widget, built from the widget folders, on the demo's files. No token.
  const enterLibrary = useCallback(async () => {
    setPhase({ name: 'loading', label: 'Opening the widget library…' });
    try {
      const source = (await DemoSource.load()).withFiles('Widget library', { [DEFAULTS.worldPath]: showroomLevel() });
      setPhase({ name: 'playing', source, world: await loadWorld(source), refresh: false });
    } catch (e) {
      setPhase({ name: 'setup', error: explain(e) });
    }
  }, []);

  const enter = useCallback(async (workspace: WorkspaceInfo, token: string | null, s: Settings) => {
    setPhase({ name: 'loading', label: `Reading ${workspace.name}…` });
    try {
      const source = new CabaneSource(workspace, token);
      const world = await loadWorld(source, { worldPath: s.worldPath });
      setPhase({ name: 'playing', source, world, refresh: true });
    } catch (e) {
      setPhase({ name: 'setup', error: explain(e) });
    }
  }, []);

  // On load: learn what the server offers, then follow the address if it says where to go.
  useEffect(() => {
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
      if (demo) return;
      const ws = p.get('ws');
      const token = loadToken() || null;
      if (ws && cfg && (cfg.serverToken || token)) {
        const s = { ...loadSettings(), workspaceId: ws, worldPath: p.get('world') ?? loadSettings().worldPath };
        try {
          const all = await listWorkspaces(token);
          const found = all.find((w) => w.id === ws);
          if (found && alive) await enter(found, token, s);
        } catch (e) {
          if (alive) setPhase({ name: 'setup', error: explain(e) });
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [enter, enterDemo, enterLibrary]);

  // While playing a real Cabane: watch the level files, and redraw when the world they describe has changed.
  const playing = phase.name === 'playing' ? phase : null;
  useEffect(() => {
    if (!playing?.refresh) return;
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
        const world = await loadWorld(source, { worldPath: settings.worldPath });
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
  }, [playing?.source, playing?.refresh, settings.worldPath]);

  if (phase.name === 'playing') {
    return <Game source={phase.source} world={phase.world} pixels={pixelsFrom(params.current.get('pixels'), settings.pixels)} steady={params.current.has('steady')} onExit={() => setPhase({ name: 'setup' })} />;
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
    <Setup
      config={config}
      settings={settings}
      error={phase.error}
      onDemo={enterDemo}
      onLibrary={enterLibrary}
      onPicture={(pixels) => {
        // Kept at once, so the demo is drawn this way too.
        const next = { ...settings, pixels, pixelsChosen: true };
        setSettings(next);
        saveSettings(next);
      }}
      onEnter={(workspace, token, s) => {
        setSettings(s);
        saveSettings(s);
        if (token) saveToken(token, s.remember);
        void enter(workspace, token, s);
      }}
    />
  );
}

function Setup({
  config,
  settings,
  error,
  onDemo,
  onLibrary,
  onPicture,
  onEnter,
}: {
  config: ServerConfig | null | undefined;
  settings: Settings;
  error?: string;
  onDemo: () => void;
  onLibrary: () => void;
  onPicture: (pixels: PixelMode) => void;
  onEnter: (workspace: WorkspaceInfo, token: string | null, settings: Settings) => void;
}) {
  const [s, setS] = useState(settings);
  const [token, setToken] = useState(loadToken);
  const [workspaces, setWorkspaces] = useState<WorkspaceInfo[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | undefined>(error);
  const serverToken = Boolean(config?.serverToken);
  const canFind = Boolean(config) && (serverToken || token.trim().length > 0);

  useEffect(() => setProblem(error), [error]);

  const find = async () => {
    setBusy(true);
    setProblem(undefined);
    try {
      const all = await listWorkspaces(token.trim() || null);
      setWorkspaces(all);
      if (!all.length) setProblem('This token reaches no workspace.');
      else if (!all.some((w) => w.id === s.workspaceId)) setS((p) => ({ ...p, workspaceId: all[0]!.id }));
    } catch (e) {
      setWorkspaces(null);
      setProblem(explain(e));
    } finally {
      setBusy(false);
    }
  };

  const chosen = workspaces?.find((w) => w.id === s.workspaceId);

  return (
    <main className="start">
      <div className="start-card">
        <h1>Walkable Cabane</h1>
        <p className="tagline">Walk through a Cabane workspace, as a level kept in the workspace draws it: rooms, and what each puts on show.</p>

        <section>
          <h2>Walk your own</h2>
          {config === undefined && <p className="muted">Looking for the game's server…</p>}
          {config === null && <p className="error">The game's server isn't answering, so only the demo is available.</p>}
          {config && (
            <p className="muted">
              Connects to <code>{config.cabaneUrl}</code>.{serverToken ? ' This server has a token of its own, so none is needed here.' : ' Your token is sent only to that Cabane, through this server, which keeps nothing.'}
            </p>
          )}
          {config && !serverToken && (
            <>
              <label>
                Personal access token
                <input type="password" value={token} autoComplete="off" spellCheck={false} placeholder="From Your settings → API keys" onChange={(e) => setToken(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && canFind && void find()} />
              </label>
              <label className="check">
                <input type="checkbox" checked={s.remember} onChange={(e) => setS({ ...s, remember: e.target.checked })} />
                Remember the token on this device
              </label>
              {loadToken() && (
                <button
                  className="link"
                  onClick={() => {
                    forgetToken();
                    setToken('');
                    setWorkspaces(null);
                  }}
                >
                  Forget the saved token
                </button>
              )}
            </>
          )}
          {config && !workspaces && (
            <button className="primary" disabled={!canFind || busy} onClick={() => void find()}>
              {busy ? 'Looking…' : 'Find my workspaces'}
            </button>
          )}
          {workspaces && workspaces.length > 0 && (
            <>
              <label>
                Workspace
                <select value={s.workspaceId} onChange={(e) => setS({ ...s, workspaceId: e.target.value })}>
                  {workspaces.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </label>
              <details>
                <summary>Where the world is written</summary>
                <label>
                  Level file
                  <input value={s.worldPath} spellCheck={false} onChange={(e) => setS({ ...s, worldPath: e.target.value || defaultSettings.worldPath })} />
                </label>
                <p className="muted">Everything in the cabin is drawn from this file and the files it names. A running game looks at them every 15 seconds.</p>
              </details>
              <button className="primary" disabled={!chosen} onClick={() => chosen && onEnter(chosen, token.trim() || null, s)}>
                Walk in
              </button>
            </>
          )}
          {problem && <p className="error">{problem}</p>}
        </section>

        <section>
          <h2>Or look around first</h2>
          <p className="muted">A small made-up workspace with one of everything the game can draw. No token, nothing saved.</p>
          <button onClick={onDemo}>Walk the demo cabin</button>
        </section>

        <section>
          <h2>Widget library</h2>
          <p className="muted">Every widget a level can use, one room each: the widget, its name, and a card with its fields and a sample to copy. No token.</p>
          <button onClick={onLibrary}>Open the widget library</button>
        </section>

        <section>
          <h2>Picture</h2>
          <label>
            How the cabin is drawn, yours or the demo
            <select
              value={s.pixels}
              onChange={(e) => {
                const pixels = e.target.value as PixelMode;
                setS({ ...s, pixels, pixelsChosen: true });
                onPicture(pixels);
              }}
            >
              <option value="chunky">Chunky: big pixels (270 lines)</option>
              <option value="retro">Retro: pixels (400 lines)</option>
              <option value="sharp">Sharp: blocky pictures, full resolution</option>
              <option value="smooth">Smooth: fine pictures, shadows and lamp glow, full resolution</option>
            </select>
          </label>
        </section>
      </div>
    </main>
  );
}
