import { useState } from 'react';
import type { PixelMode } from '../game/Game';
import type { WorkspaceInfo } from '../source/types';
import { DEFAULTS } from '../world/load';
import { createGame, deleteGame, explain, lookUp, saveState, signIn, signOut, updateGame, type GameRecord, type ServerConfig, type User } from './api';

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

export function SignIn({ onSignedIn }: { onSignedIn: (user: User) => void }) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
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
  onContinue,
  onChanged,
  onSignedOut,
}: {
  config: ServerConfig;
  user: User;
  games: GameRecord[] | null;
  pixels: PixelMode;
  onContinue: (game: GameRecord) => void;
  onChanged: () => void;
  onSignedOut: () => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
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
      await createGame({ name: name.trim(), workspaceId, levelPath: levelPath.trim() || DEFAULTS.worldPath, token: token.trim() });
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
          <div className="row">
            <button className="primary" disabled={busy || !workspaceId} onClick={() => void create()}>
              {busy ? 'Creating…' : 'Create the game'}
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

  const save = () =>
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
        <input value={levelPath} spellCheck={false} onChange={(e) => setLevelPath(e.target.value)} />
      </label>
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
          {busy ? 'Saving…' : 'Save'}
        </button>
        <button disabled={busy} className={sure ? 'danger' : ''} onClick={() => (sure ? void run(() => deleteGame(game.id)) : setSure(true))}>
          {sure ? 'Delete it, and where it was left' : 'Delete this game'}
        </button>
      </div>
      {problem && <p className="error">{problem}</p>}
    </div>
  );
}
