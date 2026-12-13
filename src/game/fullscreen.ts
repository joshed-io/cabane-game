import { useEffect, useState } from 'react';

// Fullscreen for the whole page, not just the canvas, so the panels and the map
// (ordinary HTML over the view) still show. `F` while walking and the Full screen
// button both go through `toggleFullscreen`; Esc leaves it, as the browser does.

type Doc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> | void };
type El = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };

const doc = () => document as Doc;

export const canFullscreen = (): boolean =>
  typeof document !== 'undefined' && !!(document.fullscreenEnabled || (document.documentElement as El).webkitRequestFullscreen);

export const isFullscreen = (): boolean => !!(doc().fullscreenElement || doc().webkitFullscreenElement);

export function toggleFullscreen(): void {
  const d = doc();
  const root = document.documentElement as El;
  const run = (f?: () => Promise<void> | void) => void Promise.resolve(f?.()).catch(() => {});
  if (isFullscreen()) run(d.exitFullscreen ? () => d.exitFullscreen() : d.webkitExitFullscreen?.bind(d));
  else run(root.requestFullscreen ? () => root.requestFullscreen({ navigationUI: 'hide' }) : root.webkitRequestFullscreen?.bind(root));
}

export function useFullscreen(): boolean {
  const [on, setOn] = useState(isFullscreen);
  useEffect(() => {
    const change = () => setOn(isFullscreen());
    document.addEventListener('fullscreenchange', change);
    document.addEventListener('webkitfullscreenchange', change);
    return () => {
      document.removeEventListener('fullscreenchange', change);
      document.removeEventListener('webkitfullscreenchange', change);
    };
  }, []);
  return on;
}
