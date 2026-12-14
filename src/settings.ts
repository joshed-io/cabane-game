import type { PixelMode } from './game/Game';
export type Settings = {
  pixels: PixelMode;
  /** Whether the person picked the picture themselves. Until they do, the default applies, whatever was saved. */
  pixelsChosen?: boolean;
};

const KEY = 'cabanon.settings';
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
