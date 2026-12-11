// The address bar: which screen the game is on, read and written in one place.
//
// A place is one screen a person can be on. The address holds one place at a
// time: being somewhere writes that place and clears every other. Options that
// aren't places (the picture, `?pixels=` and `&steady`, or anything else) stay
// as they are. A reload reads the address back and lands on the same screen.
//
// The places stay query strings, as the first links were: `?demo`,
// `?library` and `?game=<id>` keep working, and the Worker's static hosting
// needs nothing new. A new screen registers here: a kind in `Place`, its key
// in `KEYS`, and a line in `readPlace` and `writePlace`.

import type { GameRecord, User } from './account/api';

export type Place =
  /** The start screen. Signed out, it is the sign-in form. */
  | { at: 'start' }
  /** The start screen, signed out, with the form that makes an account. */
  | { at: 'signup' }
  /** The start screen with the new-game form open. */
  | { at: 'new' }
  /** The start screen with one game's settings open. */
  | { at: 'settings'; id: string }
  | { at: 'demo' }
  | { at: 'library' }
  /** The stress cabin: a big made-up level for measuring what a frame costs (src/widgets/stress.ts). */
  | { at: 'stress' }
  /** Walking a game of one's own. Where in it comes from the saved spot. */
  | { at: 'game'; id: string };

/** Every key that names a place. Writing a place deletes all of them first. */
export const KEYS = ['game', 'settings', 'new', 'signup', 'signin', 'library', 'demo', 'stress'] as const;

/** Places a person walks into: entering one from the start screen is a history entry. */
export const walked = (p: Place): boolean => p.at === 'demo' || p.at === 'library' || p.at === 'stress' || p.at === 'game';

/**
 * The place an address names. When an older address holds several (before this
 * module, `?library=&game=<id>` could happen), the most specific wins: a game,
 * then its settings, the forms, the library, the demo.
 */
export function readPlace(search: string | URLSearchParams): Place {
  const q = typeof search === 'string' ? new URLSearchParams(search) : search;
  const id = (k: string) => q.get(k)?.trim() || null;
  const game = id('game');
  if (game) return { at: 'game', id: game };
  const settings = id('settings');
  if (settings) return { at: 'settings', id: settings };
  if (q.has('new')) return { at: 'new' };
  if (q.has('library')) return { at: 'library' };
  if (q.has('stress')) return { at: 'stress' };
  if (q.has('demo')) return { at: 'demo' };
  if (q.has('signup')) return { at: 'signup' };
  return { at: 'start' };
}

/** `href` with its place replaced by `place`, every other place cleared, and the rest kept. */
export function writePlace(href: string, place: Place): string {
  const url = new URL(href);
  for (const k of KEYS) url.searchParams.delete(k);
  if (place.at === 'game' || place.at === 'settings') url.searchParams.set(place.at, place.id);
  else if (place.at !== 'start') url.searchParams.set(place.at, '');
  // `?demo` rather than `?demo=`: a bare key reads as it was always written.
  const search = url.searchParams.toString().replace(/=(?=&|$)/g, '');
  url.search = search ? `?${search}` : '';
  return url.toString();
}

export const samePlace = (a: Place, b: Place): boolean =>
  a.at === b.at && ('id' in a ? a.id : null) === ('id' in b ? b.id : null);

/** What `history.state` carries, so Leave knows whether Back returns to the start screen. */
export type Entry = { wc: 1; place: Place; fromStart: boolean };

const entryOf = (state: unknown): Entry | null => (state && typeof state === 'object' && (state as Entry).wc === 1 ? (state as Entry) : null);

/** The place in the address now. */
export const here = (): Place => readPlace(window.location.search);

/**
 * Writes `place` to the address. `push` adds a history entry (walking in from
 * the start screen); otherwise the current entry is replaced. Writing the place
 * already there changes nothing.
 */
export function go(place: Place, how: 'push' | 'replace' = 'replace'): void {
  const next = writePlace(window.location.href, place);
  if (next === window.location.href && entryOf(window.history.state)) return;
  if (how === 'push') {
    // Back from where one walked in is the plain start screen, whichever form was open on it.
    const start = writePlace(window.location.href, { at: 'start' });
    window.history.replaceState({ wc: 1, place: { at: 'start' }, fromStart: false } satisfies Entry, '', start);
    window.history.pushState({ wc: 1, place, fromStart: true } satisfies Entry, '', next);
  } else window.history.replaceState({ wc: 1, place, fromStart: entryOf(window.history.state)?.fromStart ?? false } satisfies Entry, '', next);
}

/**
 * Back to the start screen. When this entry was pushed from the start screen,
 * that's the browser's Back, so Forward walks in again; otherwise (a reload, a
 * shared link) the entry is replaced.
 */
export function leave(): void {
  if (entryOf(window.history.state)?.fromStart) window.history.back();
  else go({ at: 'start' });
}

/** What a game link comes to, given who is signed in and their games. */
export type Resolved =
  | { ok: true; game: GameRecord }
  /** Nobody is signed in: sign in first, and the link is followed after. */
  | { ok: false; signIn: true; message: string }
  /** Signed in, and the game isn't in the account. */
  | { ok: false; signIn: false; message: string };

/** Follows a `game` or `settings` link. It never falls back to another game. */
export function resolveGame(id: string, user: User | null, games: GameRecord[]): Resolved {
  if (!user) return { ok: false, signIn: true, message: 'This link is to a game. Sign in with the account that has it, and the game opens.' };
  const game = games.find((g) => g.id === id);
  if (game) return { ok: true, game };
  return {
    ok: false,
    signIn: false,
    message: `This link is to a game that isn't in the account you're signed in with (${user.email}). It may be someone else's, or it was deleted. Sign out and sign in with the account that has it, or go back to your games.`,
  };
}
