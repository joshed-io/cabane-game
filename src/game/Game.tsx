import { RoomSound } from './RoomSound';
import { soundState, useSound } from './audio';
import { Dialog } from '../ui/Dialog';
import { useGame } from './store';
import { Carry } from './Carry';
import { Catalogue } from './BuildPanel';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Raycaster, Vector2 } from 'three';
import type * as THREE from 'three';
import type { Source } from '../source/types';
import { CELL, planHouse, buildLayout, zoneAt, type Layout } from '../world/layout';
import { type World } from '../world/schema';
import { Ctx } from './context';
import { Hud, MapOverlay, Modal } from './Overlay';
import { Player, poseFacing, type StartAt } from './Player';
import { Scene } from './Scene';
import { aimPoint } from './aim';
import { culling } from './rooms';
import { game, interactables, player } from './store';
import { setTextureDetail } from './textures';

/**
 * Lines of pixels the view is drawn with, before it's scaled up to the window;
 * 0 is the screen's own. Sharp keeps the blocky pictures at full resolution;
 * smooth also paints them finely and softens every edge.
 */
export const PIXELS = { chunky: 270, retro: 400, sharp: 0, smooth: 0 } as const;
export type PixelMode = keyof typeof PIXELS;
export const isPixelMode = (v: unknown): v is PixelMode => typeof v === 'string' && Object.hasOwn(PIXELS, v);

/** The steps down from the screen's own resolution, taken one at a time while the view can't keep up. */
const EASE = [2, 1.5, 1, 0.75] as const;

/**
 * The most pixels the view is drawn with, in Sharp and Smooth: about a 2560×1440
 * screen. A bigger window or full screen draws this many and scales them up, so
 * going full screen costs the graphics card no more than a large window.
 */
export const MAX_PIXELS = 2560 * 1440;

function useDpr(mode: PixelMode, ease: number): number {
  const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  const { w, h } = size;
  const screen = window.devicePixelRatio || 1;
  const lines = PIXELS[mode];
  if (lines) return Math.min(screen, lines / Math.max(1, h));
  const budget = Math.sqrt(MAX_PIXELS / Math.max(1, w * h));
  return Math.min(screen, EASE[ease]!, budget);
}

/** Pictures a second while nothing moves: enough for a marker to turn and a light to blink. */
const IDLE_FPS = 15;
/** How long after the view last moved it's still drawn at the screen's full rate. */
const LINGER_MS = 400;
/** True while the view is drawn at the idle rate, which says nothing about how fast the machine is. */
const pace = { idle: true };

/**
 * Draws only as often as there's something to see. The canvas draws on demand:
 * while the player moves or looks around, every frame asks for the next, at the
 * screen's rate. Standing still, a timer asks for IDLE_FPS pictures a second,
 * so a graphics card isn't kept busy by a room where nothing happens. Any key
 * or look wakes it at once, and so does anything else that moves the player,
 * at the next idle picture.
 */
function Pace() {
  const invalidate = useThree((s) => s.invalidate);
  const last = useRef({ x: NaN, z: NaN, yaw: NaN, pitch: NaN, at: -Infinity });
  useEffect(() => {
    const wake = () => invalidate();
    const look = () => document.pointerLockElement && invalidate();
    const timer = window.setInterval(() => document.hidden || invalidate(), 1000 / IDLE_FPS);
    window.addEventListener('keydown', wake);
    window.addEventListener('resize', wake);
    document.addEventListener('mousemove', look);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('keydown', wake);
      window.removeEventListener('resize', wake);
      document.removeEventListener('mousemove', look);
      pace.idle = true;
    };
  }, [invalidate]);
  // After the player's own frame (priority order is mount order: this mounts after Player), so a step taken this frame counts.
  useFrame(() => {
    const l = last.current;
    const now = performance.now();
    if (l.x !== player.x || l.z !== player.z || l.yaw !== player.yaw || l.pitch !== player.pitch) Object.assign(l, player, { at: now });
    pace.idle = now - l.at > LINGER_MS;
    if (!pace.idle) invalidate();
  });
  return null;
}

/**
 * Watches how fast the view is drawn. Two slow stretches in a row (under 27
 * frames a second) ask for a lower resolution: a walk that keeps up matters
 * more than a fine picture. One long frame alone never counts: that's a tab
 * coming back, not a slow machine.
 */
function FrameGuard({ onSlow }: { onSlow: () => void }) {
  const win = useRef({ t: 0, n: 0, slow: 0, warm: 0 });
  useEffect(() => {
    const reset = () => Object.assign(win.current, { t: 0, n: 0, slow: 0, warm: 0 });
    document.addEventListener('visibilitychange', reset);
    return () => document.removeEventListener('visibilitychange', reset);
  }, []);
  useFrame((_, delta) => {
    const w = win.current;
    if (delta <= 0 || document.hidden) return;
    // Standing still, the view is drawn slowly on purpose: only a walk is measured.
    if (pace.idle) {
      w.t = 0;
      w.n = 0;
      return;
    }
    // The first seconds are spent making pictures and compiling, and say nothing.
    if (w.warm < 3) {
      w.warm += delta;
      return;
    }
    w.t += delta;
    w.n++;
    if (w.t < 2) return;
    w.slow = w.n / w.t < 27 ? w.slow + 1 : 0;
    w.t = 0;
    w.n = 0;
    if (w.slow >= 2) {
      w.slow = 0;
      w.warm = 0;
      onSlow();
    }
  });
  return null;
}

/** The scene, for `__wc.stats()`: what a frame has to walk. Set by `Probe`, inside the canvas. */
const probed: { scene: THREE.Scene | null; camera: THREE.Camera | null } = { scene: null, camera: null };

function Probe() {
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    probed.scene = scene;
    probed.camera = camera;
    return () => {
      probed.scene = null;
      probed.camera = null;
    };
  }, [scene, camera]);
  return null;
}

/** What the scene holds: every object, the ones a frame's drawing walks (shown, with every parent shown), and the meshes among those. */
function sceneStats(): { objects: number; walked: number; meshes: number } {
  const out = { objects: 0, walked: 0, meshes: 0 };
  const scene = probed.scene;
  if (!scene) return out;
  scene.traverse(() => out.objects++);
  const walk = (o: THREE.Object3D) => {
    if (!o.visible) return;
    out.walked++;
    if ((o as THREE.Mesh).isMesh) out.meshes++;
    for (const c of o.children) walk(c);
  };
  walk(scene);
  return out;
}

/** Handles for a test, or a curious person in the console: go somewhere, open something. */
function installDebug(layout: Layout): () => void {
  const api = {
    stats: sceneStats,
    /** Turns the culling of rooms off and on again (rooms.tsx): the picture should be the same either way. */
    cull: (on: boolean) => {
      culling.on = on;
    },
    /** The scene itself, for a closer look from the console. */
    scene: () => probed.scene,
    /** What a line through the view hits, nearest first, among what's shown: `u` and `v` from -1 to 1 across and up the view. */
    at(u: number, v: number): Array<{ name: string; distance: number; zone: number; point: number[] }> {
      const { scene, camera } = probed;
      if (!scene || !camera) return [];
      const ray = new Raycaster();
      ray.setFromCamera(new Vector2(u, v), camera);
      const hits: THREE.Intersection[] = [];
      const visit = (o: THREE.Object3D) => {
        if (!o.visible) return;
        o.raycast(ray, hits);
        o.children.forEach(visit);
      };
      visit(scene);
      return hits
        .sort((a, b) => a.distance - b.distance)
        .slice(0, 6)
        .map((h) => ({
          name: `${h.object.type}${h.object.userData.widgetId ? ` ${h.object.userData.widgetId}` : ''}${h.object.parent?.type ? ` in ${h.object.parent.type}` : ''}`,
          distance: Math.round(h.distance * 100) / 100,
          zone: zoneAt(layout, h.point.x, h.point.z),
          point: h.point.toArray().map((n) => Math.round(n * 100) / 100),
        }));
    },
    audio: soundState,
    rooms: () => layout.plans.map((p) => p.room.id),
    writing: (id: string) => {
      const p = layout.placements.find(p => p.widget.id === id);
      return p ? { kind:p.widget.kind, title:p.widget.label, text: p.widget.content?.text, footprint: p.footprint } : null;
    },
    widgets: () => layout.placements.map((p) => p.widget.id),
    props: () => layout.props.map((p) => p.key),
    state: () => ({ ...game.get(), target: game.get().target?.id ?? null, open: game.get().open?.id ?? null, player: { ...player } }),
    goto(roomId: string): boolean {
      const to =
        roomId === 'hall'
          ? layout.spawn
          : roomId === 'outside' && layout.yard
            ? layout.yard.entry
            : layout.plans.find((p) => p.room.id === roomId)?.entry;
      if (to) Object.assign(player, { x: to.x, z: to.z, yaw: to.yaw, pitch: 0 });
      return Boolean(to);
    },
    face(widgetId: string, distance?: number): boolean {
      const p = layout.placements.find((pl) => pl.widget.id === widgetId);
      if (p) Object.assign(player, poseFacing(p, distance, aimPoint(interactables.get(p.widget.id))));
      return Boolean(p);
    },
    open(widgetId: string): boolean {
      const p = layout.placements.find((pl) => pl.widget.id === widgetId);
      if (p) game.set({ open: p.widget });
      return Boolean(p);
    },
    /** Stand anywhere, facing anywhere: yaw 0 looks north, -π/2 east. */
    stand(x: number, z: number, yaw = player.yaw, pitch = 0): void {
      Object.assign(player, { x, z, yaw, pitch });
    },
    /** The hall's floor, in metres: from `x0` to `x1` along it, from `z0` to `z1` across. */
    hall: () => ({
      x0: layout.hall.cx0 * CELL,
      x1: (layout.hall.cx0 + layout.hall.len) * CELL,
      z0: layout.hall.cz0 * CELL,
      z1: (layout.hall.cz0 + layout.hall.rows) * CELL,
    }),
    /** Where the yard's front door, gate and entry are, when there is a yard. */
    yard: () =>
      layout.yard
        ? { door: layout.yard.door, gate: layout.yard.gate, entry: layout.yard.entry, cols: layout.cols, rows: layout.rows }
        : null,
    close: () => game.set({ open: null, mapOpen: false }),
    map: () => game.set({ mapOpen: true }),
  };
  (window as unknown as { __wc?: typeof api }).__wc = api;
  return () => {
    delete (window as unknown as { __wc?: typeof api }).__wc;
  };
}

export function Game({
  source,
  world,
  pixels,
  steady = false,
  start,
  savedWorldId,
  onExit,
}: {
  source: Source;
  world: World;
  pixels: PixelMode;
  steady?: boolean;
  start?: StartAt;
  savedWorldId?: string;
  onExit: () => void;
}) {
  const plan = useMemo(() => planHouse(world), [world.architecture]);
  const base = useMemo(() => buildLayout(world, plan), [plan, world.structure]);
  const layout = useMemo(() => {
    const rooms = [world.hall, ...world.rooms, ...(world.outside ? [world.outside.room] : [])];
    const current = new Map(rooms.flatMap((r) => r.widgets.map((w) => [w.id, w] as const)));
    return {
      ...base,
      plans: base.plans.map((p, i) => ({ ...p, room: world.rooms[i]! })),
      placements: base.placements.map((p) => {
        const widget = current.get(p.widget.id)!;
        return p.widget === widget ? p : { ...p, widget };
      }),
    };
  }, [base, world]);
  useEffect(() => {
    const { open, hand } = game.get();
    if (hand?.id && !layout.placements.some((p) => p.widget.id === hand.id && p.widget.kind === hand.kind)) game.set({ hand: null });
    if (open) game.set({ open: layout.placements.find((p) => p.widget.id === open.id)?.widget ?? null });
  }, [layout]);
  const soundOpen = useGame(s => s.soundOpen);
  const { prefs, change, error } = useSound(savedWorldId, world, layout);
  const [ease, setEase] = useState(0);
  const dpr = useDpr(pixels, ease);
  useEffect(() => {
    if (ease)
      console.info(
        `The view was slow to draw, so it's now drawn at ${EASE[ease]}x at most. Add &steady to the address to keep full resolution.`,
      );
  }, [ease]);
  const smooth = pixels === 'smooth';
  // Before anything is painted: the scene below makes its pictures as it mounts.
  setTextureDetail(smooth ? 4 : 1);
  const ctx = useMemo(() => ({ source, world, layout }), [source, world, layout]);

  useEffect(() => installDebug(layout), [layout]);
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
        {/* In smooth, the effects pass does the anti-aliasing, so the canvas itself needs none. */}
        <Canvas
          flat
          frameloop="demand"
          dpr={dpr}
          shadows={smooth ? 'percentage' : false}
          gl={{ antialias: false, stencil: true, powerPreference: 'high-performance' }}
          camera={{ fov: 72, near: 0.05, far: 90 }}
        >
          <Scene layout={layout} source={source} depth={smooth} />
          <Player onExit={onExit} layout={layout} start={start} />
          <Carry layout={layout} />
          <Pace />
          <Probe />
          {!PIXELS[pixels] && !steady && <FrameGuard onSlow={() => setEase((e) => Math.min(e + 1, EASE.length - 1))} />}
        </Canvas>
        <Hud onExit={onExit} />
        <MapOverlay />
        <Modal />
        <Catalogue />
        {soundOpen && (
          <Dialog label="Sound" title="Sound" context={world.name} shortcut="V" onClose={() => game.set({ soundOpen: false })}>
            {prefs ? (
              <div className="sound-controls">
                <label htmlFor="volume">Volume · {Math.round(prefs.volume * 100)}%</label>
                <input id="volume" type="range" min="0" max="100" value={Math.round(prefs.volume * 100)}
                  onChange={e => change({ ...prefs, volume: e.currentTarget.valueAsNumber / 100 })} />
                <button type="button" onClick={() => change({ ...prefs, muted: !prefs.muted })}>
                  {prefs.muted ? 'Unmute' : 'Mute'}
                </button>
                <small className="muted">Ambience is softer while a panel is open.</small>
                <RoomSound />
                {error && <span role="alert">Couldn’t sync sound settings. Change them to retry.</span>}
              </div>
            ) : 'Loading…'}
          </Dialog>
        )}
      </div>
    </Ctx.Provider>
  );
}
