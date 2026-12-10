import type { PixelMode } from './game/Game';

// What this browser remembers: the picture, for the demo and as the first
// picture of a new game. Everything else (the person, their games, their
// tokens, where each game was left) is kept by the server, with the account.

export type Settings = {
  pixels: PixelMode;
  /** Whether the person picked the picture themselves. Until they do, the default applies, whatever was saved. */
  pixelsChosen?: boolean;
};

const KEY = 'walkable-cabane.settings';
/** Where a token was kept before accounts. Cleared on load: the browser keeps no token now. */
const OLD_TOKEN = 'walkable-cabane.token';

export const defaultSettings: Settings = { pixels: 'smooth' };

export function loadSettings(): Settings {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    return kept.pixelsChosen && kept.pixels ? { pixels: kept.pixels, pixelsChosen: true } : defaultSettings;
  } catch {
    return defaultSettings;
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private mode: nothing is remembered */
  }
}

export function forgetOldToken(): void {
  try {
    sessionStorage.removeItem(OLD_TOKEN);
    localStorage.removeItem(OLD_TOKEN);
  } catch {
    /* private mode */
  }
}
