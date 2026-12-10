import { useEffect, useState } from 'react';
import type { PixelMode } from '../game/Game';
import type { WorkspaceInfo } from '../source/types';
import { DEFAULTS } from '../world/load';
import { checkLevel, createGame, deleteGame, explain, lookUp, saveState, signIn, signOut, updateGame, type GameRecord, type LevelCheck, type ServerConfig, type User } from './api';

// The start screen's account half: signing in, the list of games, and the
// forms that make and change a game. App.tsx puts it together with the demo
// and the picture.

export const PICTURES: Array<[PixelMode, string]> = [
  ['chunky', 'Chunky: big pixels (270 lines)'],
  ['retro', 'Retro: pixels (400 lines)'],
  ['sharp', 'Sharp: blocky pictures, full resolution'],
  ['smooth', 'Smooth: fine pictures, shadows and lamp glow, full resolution'],
];

function ago(t: number | null): string {
  if (!t) return '';
  const m = Math.round((Date.now() - t) / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 36) return `${h} h ago`;
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** What was found at a level path: checked before a game is saved, so a path with nothing there is said plainly. */
type Checked = { path: string; result: LevelCheck } | { path: string; failed: string } | { path: string; checking: true };

/** Does a level path need a second look before saving? True when nothing is there, or what is there is no level. */
const doubtful = (c: Checked | null, path: string): boolean => Boolean(c && c.path === path && 'result' in c && (!c.result.found || c.result.level === false));

function useLevelCheck(ask: (path: string) => Promise<LevelCheck>) {
  const [checked, setChecked] = useState<Checked | null>(null);
  const check = async (path: string): Promise<Checked> => {
    setChecked({ path, checking: true });
    let out: Checked;
    try {
      out = { path, result: await ask(path) };
    } catch (e) {
      out = { path, failed: explain(e) };
    }
    setChecked(out);
    return out;
  };
  return { checked, check, reset: () => setChecked(null) };
}

function LevelStatus({ checked, path, workspace }: { checked: Checked | null; path: string; workspace: string }) {
  if (!checked || checked.path !== path) return null;
  if ('checking' in checked) return <p className="muted small">Looking for {path}…</p>;
  if ('failed' in checked) return <p className="muted small">Couldn’t check the level file: {checked.failed}</p>;
  const { found, level } = checked.result;
  if (!found) {
    return (
      <p className="warning" role="alert">
        There is no file at <code>{path}</code> in {workspace}. The game can still be saved, and its cabin is an empty hall until a level is written there.
      </p>
    );
  }
  if (level === false) {
    return (
      <p className="warning" role="alert">
        <code>{path}</code> is there, but it holds no level (a level is a JSON object with <code>rooms</code> and <code>hall</code>). The game can still be saved.
      </p>
    );
  }
  return <p className="muted small">A level is there.</p>;
}

/** `mode` is the address's: the start screen signs in, `?signup` makes an account. */
export function SignIn({ mode, onMode, onSignedIn }: { mode: 'signin' | 'signup'; onMode: (mode: 'signin' | 'signup') => void; onSignedIn: (user: User) => void }) {
  const setMode = onMode;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const signup = mode === 'signup';
  const short = signup && password.length > 0 && password.length < 10;
  const mismatch = signup && again.length > 0 && again !== password;
  const ready = email.includes('@') && password.length > 0 && (!signup || (password.length >= 10 && again === password));

  const go = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setProblem(undefined);
    try {
      onSignedIn(await signIn(mode, email, password));
    } catch (e) {
      setProblem(explain(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        void go();
      }}
    >
      <label>
        Email
        <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label>
        Password{signup ? ', 10 characters or more' : ''}
        <input type="password" autoComplete={signup ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      {signup && (
        <label>
          The same password again
          <input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
        </label>
      )}
      {short && <p className="muted">At least 10 characters.</p>}
      {mismatch && <p className="error">The two passwords differ.</p>}
      {signup && <p className="muted">No email is sent, and there is no password reset yet: keep the password somewhere safe.</p>}
      <div className="row">
        <button className="primary" type="submit" disabled={!ready || busy}>
          {busy ? (signup ? 'Creating…' : 'Signing in…') : signup ? 'Create the account' : 'Sign in'}
        </button>
        <button
          type="button"
          className="link"
          onClick={() => {
            setMode(signup ? 'signin' : 'signup');
            setProblem(undefined);
          }}
        >
          {signup ? 'I have an account' : 'Create an account'}
        </button>
      </div>
      {problem && <p className="error">{problem}</p>}
    </form>
  );
}

export function Games({
  config,
  user,
  games,
  pixels,
  editing,
  adding,
  onEdit: setEditing,
  onAdding: setAdding,
  onContinue,
  onChanged,
  onSignedOut,
}: {
  config: ServerConfig;
  user: User;
  games: GameRecord[] | null;
  pixels: PixelMode;
  /** Which game's settings are open, and whether the new-game form is: both are in the address (address.ts). */
  editing: string | null;
  adding: boolean;
  onEdit: (id: string | null) => void;
  onAdding: (on: boolean) => void;
  onContinue: (game: GameRecord) => void;
  onChanged: () => void;
  onSignedOut: () => void;
}) {
  return (
    <>
      <p className="muted">
        Signed in as {user.email}.{' '}
        <button className="link" onClick={() => void signOut().finally(onSignedOut)}>
          Sign out
        </button>
      </p>
      {games === null && <p className="muted">Reading your games…</p>}
      {games?.length === 0 && !adding && <p className="muted">No games yet. A game is one Cabane workspace, walked with one token.</p>}
      {games?.map((g) => (
        <div className="game-card" key={g.id}>
          <div className="game-card-head">
            <div>
              <h3>{g.name}</h3>
              <p className="muted small">
                {g.workspace.name} · <code>{g.levelPath}</code> · token …{g.tokenHint}
              </p>
              <p className="small">{g.state ? `Last in ${g.state.roomName ?? g.state.room}, ${ago(g.savedAt)}` : 'Not walked yet'}</p>
            </div>
            <div className="row">
              <button className="primary" onClick={() => onContinue(g)}>
                {g.state ? 'Continue' : 'Walk in'}
              </button>
              <button onClick={() => setEditing(editing === g.id ? null : g.id)}>{editing === g.id ? 'Close' : 'Settings'}</button>
            </div>
          </div>
          {editing === g.id && (
            <EditGame
              game={g}
              pixels={g.state?.pixels ?? pixels}
              onDone={() => {
                setEditing(null);
                onChanged();
              }}
            />
          )}
        </div>
      ))}
      {games && !adding && games.length < 20 && <button onClick={() => setAdding(true)}>New game</button>}
      {adding && (
        <NewGame
          cabaneUrl={config.cabaneUrl}
          onCancel={() => setAdding(false)}
          onCreated={() => {
            setAdding(false);
            onChanged();
          }}
        />
      )}
    </>
  );
}

function NewGame({ cabaneUrl, onCancel, onCreated }: { cabaneUrl: string; onCancel: () => void; onCreated: () => void }) {
  const [token, setToken] = useState('');
  const [workspaces, setWorkspaces] = useState<WorkspaceInfo[] | null>(null);
  const [workspaceId, setWorkspaceId] = useState('');
  const [name, setName] = useState('');
  const [levelPath, setLevelPath] = useState(DEFAULTS.worldPath);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const level = useLevelCheck((path) => checkLevel({ path, token: token.trim(), workspaceId }));
  const path = levelPath.trim() || DEFAULTS.worldPath;

  const find = async () => {
    setBusy(true);
    setProblem(undefined);
    try {
      const all = await lookUp(token.trim());
      setWorkspaces(all);
      if (!all.length) setProblem('This token reaches no workspace.');
      else {
        setWorkspaceId(all[0]!.id);
        setName(all[0]!.name);
      }
    } catch (e) {
      setProblem(explain(e));
    } finally {
      setBusy(false);
    }
  };

  const create = async () => {
    setBusy(true);
    setProblem(undefined);
    try {
      // The path is looked up first. When nothing is there, that is said, and a second press saves it anyway.
      if (!doubtful(level.checked, path) && doubtful(await level.check(path), path)) return;
      await createGame({ name: name.trim(), workspaceId, levelPath: path, token: token.trim() });
      onCreated();
    } catch (e) {
      setProblem(explain(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="game-card stack">
      <h3>New game</h3>
      <p className="muted small">
        A personal access token from <code>{cabaneUrl}</code> (Your settings → API keys). This server keeps it, encrypted, and uses it only for this game's reads and
        results. It is never shown again: only its last four characters are.
      </p>
      <label>
        Personal access token
        <input
          type="password"
          value={token}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => {
            setToken(e.target.value);
            setWorkspaces(null);
          }}
        />
      </label>
      {!workspaces && (
        <div className="row">
          <button className="primary" disabled={!token.trim() || busy} onClick={() => void find()}>
            {busy ? 'Looking…' : 'Find its workspaces'}
          </button>
          <button className="link" onClick={onCancel}>
            Cancel
          </button>
        </div>
      )}
      {workspaces && workspaces.length > 0 && (
        <>
          <label>
            Workspace
            <select
              value={workspaceId}
              onChange={(e) => {
                const before = workspaces.find((w) => w.id === workspaceId);
                setWorkspaceId(e.target.value);
                level.reset();
                if (!name || name === before?.name) setName(workspaces.find((w) => w.id === e.target.value)?.name ?? '');
              }}
            >
              {workspaces.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Name
            <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Level file, in the workspace
            <input value={levelPath} spellCheck={false} onChange={(e) => setLevelPath(e.target.value)} />
          </label>
          <LevelStatus checked={level.checked} path={path} workspace={workspaces.find((w) => w.id === workspaceId)?.name ?? 'this workspace'} />
          <div className="row">
            <button className="primary" disabled={busy || !workspaceId} onClick={() => void create()}>
              {busy ? 'Creating…' : doubtful(level.checked, path) ? 'Create it anyway' : 'Create the game'}
            </button>
            <button className="link" onClick={onCancel}>
              Cancel
            </button>
          </div>
        </>
      )}
      {problem && <p className="error">{problem}</p>}
    </div>
  );
}

function EditGame({ game, pixels, onDone }: { game: GameRecord; pixels: PixelMode; onDone: () => void }) {
  const [name, setName] = useState(game.name);
  const [levelPath, setLevelPath] = useState(game.levelPath);
  const [picture, setPicture] = useState<PixelMode>(pixels);
  const [token, setToken] = useState('');
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const level = useLevelCheck((path) => checkLevel({ path, gameId: game.id }));
  const path = levelPath.trim() || DEFAULTS.worldPath;
  // Opening the settings says at once whether the level file is there.
  useEffect(() => {
    void level.check(game.levelPath);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.id, game.levelPath]);

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setProblem(undefined);
    try {
      await work();
      onDone();
    } catch (e) {
      setProblem(explain(e));
    } finally {
      setBusy(false);
    }
  };

  // A new path is looked up before saving: when nothing is there, that is said, and a second press saves it anyway.
  const save = async () => {
    if (path !== game.levelPath && !doubtful(level.checked, path)) {
      setBusy(true);
      const c = await level.check(path);
      setBusy(false);
      if (doubtful(c, path)) return;
    }
    await saveNow();
  };
  const saveNow = () =>
    run(async () => {
      const patch: { name?: string; levelPath?: string; token?: string } = {};
      if (name.trim() !== game.name) patch.name = name.trim();
      if (levelPath.trim() !== game.levelPath) patch.levelPath = levelPath.trim();
      if (token.trim()) patch.token = token.trim();
      if (Object.keys(patch).length) await updateGame(game.id, patch);
      // The picture is part of where the game was left.
      if (picture !== pixels) await saveState(game.id, { ...(game.state ?? { v: 1, room: 'hall', x: 0, z: 0, yaw: 0, pitch: 0 }), pixels: picture });
    });

  return (
    <div className="stack edit">
      <label>
        Name
        <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        Level file, in the workspace
        <input value={levelPath} spellCheck={false} onChange={(e) => setLevelPath(e.target.value)} onBlur={() => path !== level.checked?.path && void level.check(path)} />
      </label>
      <LevelStatus checked={level.checked} path={path} workspace={game.workspace.name} />
      <label>
        Picture
        <select value={picture} onChange={(e) => setPicture(e.target.value as PixelMode)}>
          {PICTURES.map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Replace the token (now …{game.tokenHint})
        <input type="password" value={token} autoComplete="off" spellCheck={false} placeholder="Leave empty to keep it" onChange={(e) => setToken(e.target.value)} />
      </label>
      <div className="row">
        <button className="primary" disabled={busy} onClick={() => void save()}>
          {busy ? 'Saving…' : path !== game.levelPath && doubtful(level.checked, path) ? 'Save anyway' : 'Save'}
        </button>
        <button disabled={busy} className={sure ? 'danger' : ''} onClick={() => (sure ? void run(() => deleteGame(game.id)) : setSure(true))}>
          {sure ? 'Delete it, and where it was left' : 'Delete this game'}
        </button>
      </div>
      {problem && <p className="error">{problem}</p>}
    </div>
  );
}
