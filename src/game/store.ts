import { useSyncExternalStore } from 'react';
import type * as THREE from 'three';
import type { Hand, preview } from '../world/build';
import type { Widget } from '../world/schema';

// What the 3D scene and the 2D interface share. The player's position changes
// every frame, so it's a plain object nobody subscribes to; the rest changes
// rarely and re-renders whoever reads it.

type Showroom = 'off' | 'loading' | 'ready' | 'failed';
const idle = { showroom: 'off' as Showroom, soundOpen: false, catalogue: false, hand: null, saving: false, issue: '', reason: '' };
export type GameState = {
  showroom: Showroom;
  soundOpen: boolean;
  catalogue: boolean;
  hand: Hand | null;
  saving: boolean;
  issue: string;
  reason: string;
  /** The widget the player is looking at, close enough to use. */
  target: Widget | null;
  /** The widget whose panel is open. */
  open: Widget | null;
  /** Where the player stands: -1 nowhere, 0 the hall, n the nth room. */
  zone: number;
  mapOpen: boolean;
  /** True while the mouse is captured for looking around. */
  locked: boolean;
};

let state: GameState = { ...idle, target: null, open: null, zone: 0, mapOpen: false, locked: false };
const listeners = new Set<() => void>();

export const game = {
  get: (): GameState => state,
  set(patch: Partial<GameState>): void {
    let changed = false;
    for (const k of Object.keys(patch) as Array<keyof GameState>) if (state[k] !== patch[k]) changed = true;
    if (!changed) return;
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  reset(): void {
    game.set({ ...idle, target: null, open: null, zone: 0, mapOpen: false, locked: false });
  },
};

export function useGame<T>(select: (s: GameState) => T): T {
  return useSyncExternalStore(game.subscribe, () => select(state));
}

/** True when the game shouldn't take keys or move: a panel or the map has the floor. */
export const paused = (): boolean => state.open !== null || state.mapOpen || state.catalogue || state.soundOpen;

export const player = { x: 0, z: 0, yaw: 0, pitch: 0 };

/** Every object in the scene that can be looked at and used, by widget id. */
export const interactables = new Map<string, THREE.Object3D>();

// The last displayed candidate. Only its explanation needs a HUD render.
export const ghost: { hand?: Hand; hit?: ReturnType<typeof preview> } = {};

export function toggleShowroom() {
  game.set({ showroom: game.get().showroom === 'off' ? 'loading' : 'off' });
}
