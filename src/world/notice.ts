import type { World } from './schema';

/**
 * What the cabin says, where it can't be missed, when its level file isn't a
 * level: missing, or holding something else. Null when the level was read.
 * `own` is a game of one's own, whose level file is chosen in its Settings;
 * the demo's levels are built in.
 */
export function levelNotice(world: Pick<World, 'level'>, own: boolean): { title: string; lines: string[] } | null {
  const { path, state, why } = world.level;
  if (state === 'found') return null;
  const fix = own
    ? 'To walk a level kept somewhere else, Leave, open this game’s Settings on the start screen and change “Level file”. Or write a level at that path: the cabin appears within a few seconds.'
    : 'Write a level at that path, and the cabin appears within a few seconds.';
  if (state === 'missing') {
    return { title: 'No level here', lines: [`This game reads its level from ${path}, and there is no file there, so the cabin is an empty hall.`, fix] };
  }
  return { title: 'This file holds no level', lines: [`This game reads its level from ${path}, but ${why ?? 'it holds no level'}, so the cabin is an empty hall.`, fix] };
}
