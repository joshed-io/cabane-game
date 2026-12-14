import { buildKey, drop } from './Carry';
import { useGameContext } from './context';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { EYE_H, carryOver, slide, zoneAt, type Layout, type Placement } from '../world/layout';
import { REACH, pick } from './aim';
import { game, interactables, paused, player } from './store';
import { toggleFullscreen } from './fullscreen';

// The player: a camera at eye height that walks the floor plan.
//
//   W A S D / arrows   move (left and right arrows turn)
//   mouse              look, once the canvas has been clicked
//   E / Enter / click  use what you're looking at; E again closes it
//   M                  the map
//
// A panel or the map needs a pointer to click with, so the mouse is let go while
// one is open and taken back when it closes: nobody has to click the view again.
//
// Keys are read by position (`code`), so the same four keys move on any layout.

const WALK = 4.6;
const RUN = 8;
const TURN = 2.4;
const LOOK = 0.0022;

const centre = new THREE.Vector2(0, 0);

/**
 * Stand in front of a widget, facing it. With `aim`, the middle of what it draws (see `aimPoint`),
 * the centre square lands on that; without, the view looks down at something on a table or the floor.
 */
export function poseFacing(
  p: Placement,
  distance = p.mount === 'table' ? 1.5 : 1.9,
  aim?: { x: number; y: number; z: number } | null,
): { x: number; z: number; yaw: number; pitch: number } {
  const x = p.x + Math.sin(p.rotY) * distance;
  const z = p.z + Math.cos(p.rotY) * distance;
  if (aim) {
    const dx = aim.x - x;
    const dz = aim.z - z;
    return { x, z, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(aim.y - EYE_H, Math.hypot(dx, dz)) };
  }
  return { x, z, yaw: Math.atan2(-(p.x - x), -(p.z - z)), pitch: p.mount === 'table' ? -0.4 : p.mount === 'floor' ? -0.25 : 0 };
}

/** True while the person is typing in a field, where E is a letter and not a command. */
const typing = (e: KeyboardEvent): boolean => {
  const t = e.target as HTMLElement | null;
  return Boolean(t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)));
};

/** Where a game opens, given its layout: a saved spot, or null for the hall's start. */
export type StartAt = (layout: Layout) => { x: number; z: number; yaw: number; pitch: number } | null;

export function Player({ layout, start }: { layout: Layout; start?: StartAt }) {
  const { source } = useGameContext();
  const { camera, gl, scene } = useThree();
  const keys = useRef(new Set<string>());
  const raycaster = useMemo(() => {
    const r = new THREE.Raycaster();
    r.far = REACH;
    return r;
  }, []);
  const byId = useMemo(() => new Map(layout.placements.map((p) => [p.widget.id, p])), [layout]);
  const step = useRef(0);
  const aimed = useRef<{ view: number; layout: Layout | null; frames: number; id: string | null }>({
    view: NaN,
    layout: null,
    frames: 0,
    id: null,
  });

  // A new layout keeps the player where they were in their room, when that room is still there;
  // otherwise they start again at the door.
  const before = useRef<Layout | null>(null);
  useEffect(() => {
    const prev = before.current;
    before.current = layout;
    const fresh = player.x === 0 && player.z === 0;
    const kept = prev && prev !== layout && !fresh ? carryOver(prev, layout, player) : null;
    // A saved game opens where it was left. (Fresh again on React's second run in development, so not tied to `prev`.)
    const resumed = fresh && start ? start(layout) : null;
    if (kept) Object.assign(player, kept);
    else if (resumed) Object.assign(player, resumed);
    else if (fresh || zoneAt(layout, player.x, player.z) < 0 || (prev && prev !== layout))
      Object.assign(player, { ...layout.spawn, pitch: 0 });
  }, [layout.floor]);

  useEffect(() => {
    const canvas = gl.domElement;
    const use = () => {
      const { target, hand } = game.get();
      if (hand) return void drop(source);
      if (target && !paused()) game.set({ open: target });
    };
    // Whatever opens a panel or the map (a key, a click, a button), the mouse is freed for it,
    // and comes back when it closes if it was held before.
    let was = paused();
    let holdAgain = false;
    let closedAt = -Infinity;
    // Taking the mouse and letting it go. Q does both from the keyboard, for when Esc is wanted
    // elsewhere (it ends dictation, for one): it acts only while walking, never in a panel's field.
    const hold = () => void Promise.resolve(canvas.requestPointerLock()).catch(() => {});
    const free = () => document.exitPointerLock();
    const unsubscribe = game.subscribe(() => {
      const now = paused();
      if (now === was) return;
      was = now;
      keys.current.clear();
      if (now) {
        holdAgain = document.pointerLockElement === canvas;
        if (holdAgain) free();
      } else {
        closedAt = performance.now();
        // No click is needed for this: the browser allows taking the mouse back after the page itself let it go.
        if (holdAgain && document.hasFocus()) hold();
        holdAgain = false;
      }
    });
    const down = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (paused()) {
        if (game.get().catalogue) {
          if (!e.repeat && (e.code === 'KeyB' || e.code === 'Escape')) game.set({ catalogue: false });
          return;
        }
        if (e.code === 'KeyM' && game.get().mapOpen) game.set({ mapOpen: false });
        // E closes the panel it opened. Closing goes through the store, so the subscription above takes the mouse back.
        else if (e.code === 'KeyE' && !e.repeat && game.get().open && !typing(e)) {
          e.preventDefault();
          game.set({ open: null });
        }
        return;
      }
      if (buildKey(e.code, e.repeat)) {
        e.preventDefault();
        return;
      }
      if (e.code === 'KeyE' || e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) use();
        return;
      }
      if (e.code === 'KeyM') {
        game.set({ mapOpen: true });
        return;
      }
      if (e.code === 'KeyF') {
        // Fullscreen on and off; Esc also leaves it.
        if (!e.repeat && !typing(e)) toggleFullscreen();
        return;
      }
      if (e.code === 'KeyQ') {
        // Lets the mouse go, or takes it back where the browser allows it from a key press.
        if (e.repeat || typing(e)) return;
        if (document.pointerLockElement === canvas) free();
        else hold();
        return;
      }
      if (e.code.startsWith('Arrow')) e.preventDefault();
      keys.current.add(e.code);
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.code);
    const blur = () => keys.current.clear();
    // Chromium can report the cursor's jump from a panel button back to
    // the locked centre as mouse movement. Compare event times, since a slow frame can delay delivery.
    let lockedAt = -Infinity;
    const move = (e: MouseEvent) => {
      if (document.pointerLockElement !== canvas || !game.get().locked || paused() || e.timeStamp - lockedAt < 60) return;
      player.yaw -= e.movementX * LOOK;
      player.pitch = Math.max(-1.35, Math.min(1.35, player.pitch - e.movementY * LOOK));
    };
    const click = () => {
      // The click that closed a panel isn't also a click on what's behind it.
      if (paused() || performance.now() - closedAt < 300) return;
      if (document.pointerLockElement === canvas) use();
      else hold();
    };
    const lock = (event: Event) => {
      lockedAt = event.timeStamp;
      game.set({ locked: document.pointerLockElement === canvas });
    };

    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    document.addEventListener('mousemove', move);
    document.addEventListener('pointerlockchange', lock);
    canvas.addEventListener('click', click);
    return () => {
      unsubscribe();
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
      document.removeEventListener('mousemove', move);
      document.removeEventListener('pointerlockchange', lock);
      canvas.removeEventListener('click', click);
    };
  }, [gl, source]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const k = keys.current;
    let moving = false;
    if (!paused()) {
      if (k.has('ArrowLeft')) player.yaw += TURN * dt;
      if (k.has('ArrowRight')) player.yaw -= TURN * dt;
      const forward = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
      const strafe = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
      if (forward || strafe) {
        const speed = (k.has('ShiftLeft') || k.has('ShiftRight') ? RUN : WALK) * dt;
        const norm = Math.hypot(forward, strafe);
        const sin = Math.sin(player.yaw);
        const cos = Math.cos(player.yaw);
        // Forward is (-sin, -cos); right is (cos, -sin).
        const dx = ((-sin * forward + cos * strafe) / norm) * speed;
        const dz = ((-cos * forward - sin * strafe) / norm) * speed;
        const next = slide(layout, player.x, player.z, dx, dz);
        moving = next.x !== player.x || next.z !== player.z;
        player.x = next.x;
        player.z = next.z;
      }
    }
    if (moving) step.current += dt * 9;
    const bob = moving ? Math.sin(step.current) * 0.035 : 0;
    camera.position.set(player.x, EYE_H + bob, player.z);
    camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');

    const zone = zoneAt(layout, player.x, player.z);
    let target = null;
    if (!paused() && !game.get().hand) {
      // What the centre square is on, if it's a widget in the room the player is in (aim.ts).
      // Picked again when the view moves, and twice a second anyway in case something in the room did.
      const view = camera.position.x + camera.position.y * 7 + camera.position.z * 13 + player.yaw * 17 + player.pitch * 19;
      const last = aimed.current;
      if (last.view !== view || last.layout !== layout || ++last.frames > 30) {
        camera.updateMatrixWorld();
        raycaster.setFromCamera(centre, camera);
        const id = pick(raycaster, scene, interactables, (wid) => byId.get(wid)?.zone === zone);
        aimed.current = { view, layout, frames: 0, id };
      }
      const id = aimed.current.id;
      target = id ? (byId.get(id)?.widget ?? null) : null;
    } else target = game.get().target;
    game.set({ zone, target });
  });

  return null;
}
