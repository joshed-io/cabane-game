import { useCallback, useEffect, useRef } from 'react';
import type { PixelMode } from '../game/Game';
import type { StartAt } from '../game/Player';
import { game, player } from '../game/store';
import { blocked, zoneAt } from '../world/layout';
import type { World } from '../world/schema';
import { saveState, type SavedState } from './api';

// A game remembers where it was left: the room, the spot, which way the player
// faced, and the picture. It's saved on the server, so "Continue" works on any
// device.
//
// Writes are counted on Cloudflare's free plan, so a save is sent only when
// something changed, at most every SAVE_MS while playing, and once more when
// the page is hidden or the game is left. Never per frame.

export const SAVE_MS = 12_000;
/** What a saved place calls the yard, as it calls the hall `hall`. */
export const OUTSIDE = 'outside';

const round = (v: number, step: number) => Math.round(v / step) * step;

/** Where the player stands now, as a saved state. Null when that's nowhere a game can open. */
export function whereNow(world: World, pixels: PixelMode | undefined): SavedState | null {
  // Reset between games: there's nobody standing anywhere.
  if (player.x === 0 && player.z === 0) return null;
  const { zone } = game.get();
  // Rooms are laid out in the level's order: zone n is the level's nth room, and the yard comes after the last.
  const room = zone === 0 ? { id: 'hall', name: 'the hall' } : world.outside && zone === world.rooms.length + 1 ? { id: OUTSIDE, name: 'outside' } : world.rooms[zone - 1];
  if (!room) return null;
  return {
    v: 1,
    room: room.id,
    roomName: room.name,
    x: round(player.x, 0.01),
    z: round(player.z, 0.01),
    yaw: round(player.yaw, 0.01),
    pitch: round(player.pitch, 0.01),
    ...(pixels ? { pixels } : {}),
  };
}

/**
 * Where a saved game opens: the same spot, when it's still floor in the same
 * room; else that room's door; else (the room is gone) the start of the hall.
 */
export function startFrom(saved: SavedState | null): StartAt | undefined {
  if (!saved) return undefined;
  return (layout) => {
    // The yard, when the level still has one; a room of that name only when it hasn't.
    const yard = saved.room === OUTSIDE ? layout.yard : undefined;
    const plan = saved.room === 'hall' || yard ? null : layout.plans.find((p) => p.room.id === saved.room);
    const zone = saved.room === 'hall' ? 0 : yard ? yard.zone : (plan?.zone ?? -1);
    if (zone < 0) return null;
    if (zoneAt(layout, saved.x, saved.z) === zone && !blocked(layout, saved.x, saved.z)) {
      return { x: saved.x, z: saved.z, yaw: saved.yaw, pitch: saved.pitch };
    }
    return plan ? { ...plan.entry, pitch: 0 } : yard ? { ...yard.entry, pitch: 0 } : null;
  };
}

/**
 * Keeps a game's saved state up to date while it's played. Returns `saveNow`,
 * to call just before leaving the game: by the time this hook hears the game
 * has gone, the player has already been reset.
 */
export function useSaving(gameId: string | null, world: World | null, pixels: PixelMode | undefined, saved: SavedState | null): () => void {
  const worldRef = useRef(world);
  worldRef.current = world;
  const last = useRef('');

  const save = useCallback(
    (keepalive: boolean) => {
      const w = worldRef.current;
      if (!gameId || !w) return;
      const now = whereNow(w, pixels);
      if (!now) return;
      const key = JSON.stringify(now);
      if (key === last.current) return;
      last.current = key;
      saveState(gameId, now, keepalive).catch((e) => {
        // Tried again at the next tick.
        last.current = '';
        console.warn("The game's place wasn't saved.", e);
      });
    },
    [gameId, pixels],
  );

  useEffect(() => {
    if (!gameId) return;
    // What the server already has isn't sent again.
    last.current = saved ? JSON.stringify(saved) : '';
    const timer = window.setInterval(() => document.hidden || save(false), SAVE_MS);
    const hidden = () => document.hidden && save(true);
    const leaving = () => save(true);
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', leaving);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', leaving);
    };
    // `saved` is where this game opened; it's read once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameId, save]);

  return useCallback(() => save(true), [save]);
}
