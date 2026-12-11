import { afterEach, describe, expect, it } from 'vitest';
import type { GameRecord } from './account/api';
import { go, here, leave, readPlace, resolveGame, samePlace, writePlace, type Place } from './address';

const BASE = 'https://game.example/';
const PLACES: Place[] = [
  { at: 'start' },
  { at: 'signup' },
  { at: 'new' },
  { at: 'settings', id: 'g1' },
  { at: 'demo' },
  { at: 'library' },
  { at: 'stress' },
  { at: 'game', id: 'g1' },
];
const search = (href: string) => new URL(href).search;

describe('the address', () => {
  it('round-trips every place', () => {
    for (const p of PLACES) expect(readPlace(search(writePlace(BASE, p)))).toEqual(p);
  });

  it('writes each place plainly', () => {
    expect(PLACES.map((p) => search(writePlace(BASE, p)))).toEqual(['', '?signup', '?new', '?settings=g1', '?demo', '?library', '?stress', '?game=g1']);
  });

  it('entering one place clears every other', () => {
    // Everything at once, as an address could hold before.
    const messy = `${BASE}?demo&library=&game=g9&settings=g8&new&signup&signin`;
    for (const p of PLACES) {
      const next = writePlace(messy, p);
      expect(readPlace(search(next))).toEqual(p);
      const keys = [...new URL(next).searchParams.keys()];
      expect(keys.length).toBe(p.at === 'start' ? 0 : 1);
    }
  });

  it("keeps the picture options and anything that isn't a place", () => {
    const next = writePlace(`${BASE}?library=&pixels=retro&steady&v=2`, { at: 'game', id: 'abc' });
    expect(search(next)).toBe('?pixels=retro&steady&v=2&game=abc');
    expect(search(writePlace(next, { at: 'start' }))).toBe('?pixels=retro&steady&v=2');
  });

  it('reads the old links as they were', () => {
    expect(readPlace('?demo')).toEqual({ at: 'demo' });
    expect(readPlace('?demo=&pixels=chunky')).toEqual({ at: 'demo' });
    expect(readPlace('?library')).toEqual({ at: 'library' });
    expect(readPlace('?game=g1&pixels=retro')).toEqual({ at: 'game', id: 'g1' });
    expect(readPlace('?signin')).toEqual({ at: 'start' });
    expect(readPlace('')).toEqual({ at: 'start' });
    expect(readPlace('?game=')).toEqual({ at: 'start' });
  });

  it('reads the address Josh reloaded on as his game, not the library', () => {
    expect(readPlace('?library=&game=g1')).toEqual({ at: 'game', id: 'g1' });
    expect(readPlace('?demo&game=g1')).toEqual({ at: 'game', id: 'g1' });
  });

  it('tells places apart by their game', () => {
    expect(samePlace({ at: 'game', id: 'a' }, { at: 'game', id: 'a' })).toBe(true);
    expect(samePlace({ at: 'game', id: 'a' }, { at: 'game', id: 'b' })).toBe(false);
    expect(samePlace({ at: 'game', id: 'a' }, { at: 'settings', id: 'a' })).toBe(false);
  });
});

describe('a game link', () => {
  const game = { id: 'g1', name: 'Mine' } as GameRecord;
  const user = { email: 'josh@example.invalid' };

  it("opens the person's own game", () => {
    expect(resolveGame('g1', user, [game])).toEqual({ ok: true, game });
  });

  it("refuses, in words, a game that isn't in the account, and opens nothing else", () => {
    const r = resolveGame('someone-elses', user, [game]);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.signIn).toBe(false);
    expect(r.message).toMatch(/isn't in the account you're signed in with \(josh@example\.invalid\)/);
  });

  it('asks a signed-out person to sign in first', () => {
    const r = resolveGame('g1', null, []);
    expect(r).toMatchObject({ ok: false, signIn: true });
    if (!r.ok) expect(r.message).toMatch(/Sign in/);
  });
});

// A browser's history, as much of it as address.ts uses.
function fakeBrowser(start: string) {
  const entries: Array<{ url: string; state: unknown }> = [{ url: start, state: null }];
  let at = 0;
  const location = {
    get href() {
      return entries[at]!.url;
    },
    get search() {
      return new URL(entries[at]!.url).search;
    },
  };
  const history = {
    get state() {
      return entries[at]!.state;
    },
    get length() {
      return entries.length;
    },
    pushState(state: unknown, _: string, url: string) {
      entries.splice(at + 1);
      entries.push({ url: String(url), state });
      at++;
    },
    replaceState(state: unknown, _: string, url: string) {
      entries[at] = { url: String(url), state };
    },
    back() {
      if (at > 0) at--;
    },
    forward() {
      if (at < entries.length - 1) at++;
    },
  };
  (globalThis as { window?: unknown }).window = { location, history };
  return { history, location, entries };
}

describe('history', () => {
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it('walking in is one entry; Back returns to a clean start screen, Forward walks in again', () => {
    const b = fakeBrowser(`${BASE}?settings=g1&pixels=retro`);
    go(readPlace(b.location.search));
    go({ at: 'game', id: 'g1' }, 'push');
    expect(b.location.search).toBe('?pixels=retro&game=g1');
    expect(b.history.length).toBe(2);
    b.history.back();
    expect(here()).toEqual({ at: 'start' });
    expect(b.location.search).toBe('?pixels=retro');
    b.history.forward();
    expect(here()).toEqual({ at: 'game', id: 'g1' });
  });

  it('Leave goes back when the game was walked into, and replaces the entry after a reload or a link', () => {
    const b = fakeBrowser(BASE);
    go({ at: 'library' }, 'push');
    leave();
    expect(here()).toEqual({ at: 'start' });
    expect(b.history.length).toBe(2);

    const c = fakeBrowser(`${BASE}?game=g1`);
    go({ at: 'game', id: 'g1' });
    leave();
    expect(c.location.href).toBe(BASE);
    expect(c.history.length).toBe(1);
  });

  it('writing the place already there adds nothing', () => {
    const b = fakeBrowser(`${BASE}?demo`);
    go({ at: 'demo' });
    go({ at: 'demo' });
    expect(b.history.length).toBe(1);
    expect(b.location.search).toBe('?demo');
  });
});
