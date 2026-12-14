import type { PixelMode } from '../game/Game';
import { deriveKey, normalEmail } from './password';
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

const MESSAGES: Record<string, string> = {
  wrong_email_or_password: "That email and password don't match an account.",
  email_taken: 'There is already an account with that email. Sign in instead.',
  invalid_email: "That doesn't look like an email address.",
  too_many_attempts: 'Too many tries. Wait a while and try again.',
  signed_out: 'You were signed out. Sign in again.',
  accounts_unavailable: "Accounts aren't available on this server right now.",
};
export async function call<T>(method: string, path: string, body?: unknown, init: RequestInit = {}): Promise<T> {
  const request: RequestInit = {
    method,
    credentials: 'same-origin',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    ...init,
  };
  // Only retry a transaction the server explicitly rolled back. Reuse the
  // same item ids and patch, so the server merges against the latest row.
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(path, request);
    const json = await res.json().catch(() => null);
    if (res.status === 409 && json?.stale === true && attempt < 2) {
      await new Promise((resolve) => setTimeout(resolve, (80 + Math.random() * 120) * 2 ** attempt));
      continue;
    }
    if (!res.ok) throw new Error(MESSAGES[json?.error] ?? json?.error ?? res.statusText);
    return json as T;
  }
}

export const me = async (): Promise<User | null> => (await call<{ user: User | null }>('GET', '/api/me')).user;

export async function signIn(mode: 'signin' | 'signup', email: string, password: string): Promise<User> {
  const derived = await deriveKey(email, password);
  return (await call<{ user: User }>('POST', `/api/${mode}`, { email: normalEmail(email), password: derived })).user;
}

export const signOut = (): Promise<unknown> => call('POST', '/api/signout', {});

export const explain = (e: unknown) => (e instanceof Error ? e.message : String(e));
export const saveState = (id: string, state: SavedState, keepalive: boolean) =>
  call('PUT', '/api/worlds/' + id + '/state', state, { keepalive });
export function operation<T>(id: string, name: string, args: unknown = {}) {
  return call<T>('POST', '/api/worlds/' + id + '/ops/' + name, args);
}
