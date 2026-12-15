import type { Source } from '../source/types';
import { buildKey } from './Carry';
import { game, paused, toggleShowroom } from './store';

export function interact() {
  if (paused()) return;
  const { target, hand } = game.get();
  if (!hand && target) game.set({ open: target });
}

// Walking shortcuts only. Once a dialog opens it owns the keyboard.
export function actionKey(e: KeyboardEvent, source: Source) {
  if (buildKey(e.code, e.repeat, source)) return true;
  if (source.id === 'library' && e.code === 'KeyL') {
    if (!e.repeat) toggleShowroom();
  } else if (e.code === 'KeyV') {
    if (!e.repeat) game.set({ soundOpen: true });
  } else if (e.code === 'KeyM') {
    if (!e.repeat) game.set({ mapOpen: true });
  } else if (e.code === 'KeyB') {
    if (!e.repeat && !game.get().hand && !game.get().saving) game.set({ catalogue: true });
  } else if (e.code === 'KeyE' || e.code === 'Enter' || e.code === 'Space') {
    if (e.code !== 'KeyE' && e.target instanceof HTMLButtonElement) return false;
    if (!e.repeat) interact();
  } else return false;
  return true;
}
