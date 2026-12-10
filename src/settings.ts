import type { PixelMode } from './game/Game';
import { DEFAULTS } from './world/load';

// What the start screen remembers. The token is kept apart from the rest: for
// the tab only, unless the person asks for it to be remembered on this device.

export type Settings = {
  workspaceId: string;
  worldPath: string;
  roomFile: string;
  pixels: PixelMode;
  /** Whether the person picked the picture themselves. Until they do, the default applies, whatever was saved. */
  pixelsChosen?: boolean;
  remember: boolean;
};

const KEY = 'walkable-cabane.settings';
const TOKEN = 'walkable-cabane.token';

export const defaultSettings: Settings = {
  workspaceId: '',
  worldPath: DEFAULTS.worldPath,
  roomFile: DEFAULTS.roomFile,
  pixels: 'smooth',
  remember: false,
};

export function loadSettings(): Settings {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    if (!kept.pixelsChosen) delete kept.pixels;
    return { ...defaultSettings, ...kept };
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

export function loadToken(): string {
  try {
    return sessionStorage.getItem(TOKEN) ?? localStorage.getItem(TOKEN) ?? '';
  } catch {
    return '';
  }
}

export function saveToken(token: string, remember: boolean): void {
  try {
    sessionStorage.setItem(TOKEN, token);
    if (remember) localStorage.setItem(TOKEN, token);
    else localStorage.removeItem(TOKEN);
  } catch {
    /* private mode */
  }
}

export function forgetToken(): void {
  try {
    sessionStorage.removeItem(TOKEN);
    localStorage.removeItem(TOKEN);
  } catch {
    /* private mode */
  }
}
