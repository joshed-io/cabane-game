import { useEffect, useMemo, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import type { Source } from '../source/types';
import { buildLayout, type Layout } from '../world/layout';
import { normalizeThing, type Thing, type World } from '../world/schema';
import { Ctx } from './context';
import { Hud, MapOverlay, Modal } from './Overlay';
import { Player, poseFacing } from './Player';
import { Scene } from './Scene';
import { game, player } from './store';
import { setTextureDetail } from './textures';

/**
 * Lines of pixels the view is drawn with, before it's scaled up to the window;
 * 0 is the screen's own. Sharp keeps the blocky pictures at full resolution;
 * smooth also paints them finely and softens every edge.
 */
export const PIXELS = { chunky: 270, retro: 400, sharp: 0, smooth: 0 } as const;
export type PixelMode = keyof typeof PIXELS;
export const isPixelMode = (v: unknown): v is PixelMode => typeof v === 'string' && v in PIXELS;

/** The note at the end of the hall: what this cabin holds, and how to move. */
function welcome(world: World): Thing {
  const rooms = world.rooms.map((r) => `- **${r.name}**: ${r.things.length} ${r.things.length === 1 ? 'thing' : 'things'}`).join('\n');
  const text = [
    `# ${world.name}`,
    world.rooms.length ? `${world.rooms.length} rooms off this hall:\n\n${rooms}` : 'No rooms yet.',
    'Everything here is drawn from files in the workspace. Change a file and the cabin changes; the game itself knows no room by name.',
    '**Moving:** W A S D or the arrow keys. Click the view to look with the mouse. **E** uses what you are looking at, **M** opens the map.',
  ].join('\n\n');
  return normalizeThing({ type: 'note', id: 'welcome', label: 'Welcome', title: world.name, text }, 'hall', 0);
}

function useDpr(mode: PixelMode): number {
  const [h, setH] = useState(() => window.innerHeight);
  useEffect(() => {
    const on = () => setH(window.innerHeight);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  const lines = PIXELS[mode];
  return lines ? Math.min(window.devicePixelRatio || 1, lines / Math.max(1, h)) : Math.min(window.devicePixelRatio || 1, 2);
}

/** Handles for a test, or a curious person in the console: go somewhere, open something. */
function installDebug(layout: Layout): () => void {
  const api = {
    rooms: () => layout.plans.map((p) => p.room.id),
    things: () => layout.placements.map((p) => p.thing.id),
    state: () => ({ ...game.get(), target: game.get().target?.id ?? null, open: game.get().open?.id ?? null, player: { ...player } }),
    goto(roomId: string): boolean {
      const to = roomId === 'hall' ? layout.spawn : layout.plans.find((p) => p.room.id === roomId)?.entry;
      if (to) Object.assign(player, { x: to.x, z: to.z, yaw: to.yaw, pitch: 0 });
      return Boolean(to);
    },
    face(thingId: string, distance?: number): boolean {
      const p = layout.placements.find((pl) => pl.thing.id === thingId);
      if (p) Object.assign(player, { ...poseFacing(p, distance), pitch: p.mount === 'floor' ? -0.25 : 0 });
      return Boolean(p);
    },
    open(thingId: string): boolean {
      const p = layout.placements.find((pl) => pl.thing.id === thingId);
      if (p) game.set({ open: p.thing });
      return Boolean(p);
    },
    close: () => game.set({ open: null, mapOpen: false }),
    map: () => game.set({ mapOpen: true }),
  };
  (window as unknown as { __wc?: typeof api }).__wc = api;
  return () => {
    delete (window as unknown as { __wc?: typeof api }).__wc;
  };
}

export function Game({ source, world, pixels, onExit }: { source: Source; world: World; pixels: PixelMode; onExit: () => void }) {
  const layout = useMemo(() => buildLayout(world, [welcome(world), ...world.hall]), [world]);
  const dpr = useDpr(pixels);
  const smooth = pixels === 'smooth';
  // Before anything is painted: the scene below makes its pictures as it mounts.
  setTextureDetail(smooth ? 4 : 1);
  const ctx = useMemo(() => ({ source, world, layout }), [source, world, layout]);

  useEffect(() => installDebug(layout), [layout]);
  useEffect(() => {
    if (layout.dropped.length) console.warn(`${layout.dropped.length} things didn't fit in their rooms:`, layout.dropped.map((t) => t.id));
    if (world.warnings.length) console.warn('World warnings:', world.warnings);
  }, [layout, world]);
  // Leaving the game leaves nothing behind for the next one.
  useEffect(
    () => () => {
      game.reset();
      Object.assign(player, { x: 0, z: 0, yaw: 0, pitch: 0 });
    },
    [],
  );

  return (
    <Ctx.Provider value={ctx}>
      <div className="game" data-pixels={pixels}>
        <Canvas flat dpr={dpr} gl={{ antialias: smooth, powerPreference: 'high-performance' }} camera={{ fov: 72, near: 0.05, far: 90 }}>
          <Scene layout={layout} source={source} />
          <Player layout={layout} />
        </Canvas>
        <Hud onExit={onExit} />
        <MapOverlay />
        <Modal />
      </div>
    </Ctx.Provider>
  );
}
