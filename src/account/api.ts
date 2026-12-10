import type { PixelMode } from '../game/Game';
import { HttpError } from '../source/cabane';
import type { WorkspaceInfo } from '../source/types';
import { deriveKey, normalEmail } from './password';

// The account's side of the game's server (server/api.mjs): who is signed in,
// their games, and where each game was left. The session is a cookie the page
// can't read; every call here sends it by being on the same origin.

export type User = { email: string };

/** Where a game was left. A log of actions will sit beside it, not in it. */
export type SavedState = {
  v: 1;
  /** 'hall', or the id of the room in the level. */
  room: string;
  /** The room's name when it was saved, for the list of games. */
  roomName?: string;
  x: number;
  z: number;
  yaw: number;
  pitch: number;
  pixels?: PixelMode;
};

export type GameRecord = {
  id: string;
  name: string;
  workspace: WorkspaceInfo;
  levelPath: string;
  /** The token's last four characters: all of it the browser is ever given back. */
  tokenHint: string;
  createdAt: number;
  updatedAt: number;
  state: SavedState | null;
  savedAt: number | null;
};

export type ServerConfig = { cabaneUrl: string; accounts: boolean };

const MESSAGES: Record<string, string> = {
  wrong_email_or_password: "That email and password don't match an account.",
  email_taken: 'There is already an account with that email. Sign in instead.',
  invalid_email: "That doesn't look like an email address.",
  too_many_attempts: 'Too many tries. Wait a while and try again.',
  token_refused: "Cabane didn't accept that token. Check it's a personal access token that hasn't expired or been revoked.",
  token_unreadable: "This game's token can no longer be read. Replace it in the game's settings.",
  workspace_not_reached: "That token doesn't reach this workspace.",
  too_many_games: 'An account holds 20 games at most. Delete one first.',
  invalid_level_path: 'The level file is a workspace path, starting with /.',
  signed_out: 'You were signed out. Sign in again.',
  accounts_unavailable: "Accounts aren't available on this server right now.",
};

export const explain = (e: unknown): string =>
  e instanceof HttpError ? (MESSAGES[e.message] ?? `The server answered ${e.status}: ${e.message}`) : e instanceof Error ? e.message : String(e);

async function call<T>(method: string, path: string, body?: unknown, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    ...init,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new HttpError(res.status, json?.error ?? res.statusText);
  return json as T;
}

export async function fetchServerConfig(): Promise<ServerConfig> {
  const res = await fetch('/api/config');
  if (!res.ok) throw new HttpError(res.status, 'The game server is not answering at /api/config.');
  return res.json();
}

export const me = async (): Promise<User | null> => (await call<{ user: User | null }>('GET', '/api/me')).user;

export async function signIn(mode: 'signin' | 'signup', email: string, password: string): Promise<User> {
  const derived = await deriveKey(email, password);
  return (await call<{ user: User }>('POST', `/api/${mode}`, { email: normalEmail(email), password: derived })).user;
}

export const signOut = (): Promise<unknown> => call('POST', '/api/signout', {});

/** The workspaces a token reaches. The server keeps nothing of it. */
export const lookUp = async (token: string): Promise<WorkspaceInfo[]> => (await call<{ workspaces: WorkspaceInfo[] }>('POST', '/api/lookup', { token })).workspaces;

/** Whether a level file is there: for a game being made (its token and workspace) or an existing one (its id). The server keeps nothing. */
export type LevelCheck = { path: string; found: boolean; level: boolean | null };
export const checkLevel = (args: { path: string } & ({ gameId: string } | { token: string; workspaceId: string })): Promise<LevelCheck> =>
  call<LevelCheck>('POST', '/api/level-check', args);

export const listGames = async (): Promise<GameRecord[]> => (await call<{ games: GameRecord[] }>('GET', '/api/games')).games;

export const createGame = async (g: { name: string; workspaceId: string; levelPath: string; token: string }): Promise<GameRecord> =>
  (await call<{ game: GameRecord }>('POST', '/api/games', g)).game;

export const updateGame = async (id: string, patch: { name?: string; levelPath?: string; token?: string }): Promise<GameRecord> =>
  (await call<{ game: GameRecord }>('PATCH', `/api/games/${id}`, patch)).game;

export const deleteGame = (id: string): Promise<unknown> => call('DELETE', `/api/games/${id}`, {});

/** `keepalive` lets the save finish while the page is closing. */
export const saveState = (id: string, state: SavedState, keepalive = false): Promise<unknown> => call('PUT', `/api/games/${id}/state`, state, { keepalive });
