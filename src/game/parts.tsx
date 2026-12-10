import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Source } from '../source/types';
import type { Placement } from '../world/layout';
import type { Widget } from '../world/schema';
import type { Style } from '../world/style';
import { picture, type Picture } from './images';
import { FONT, drawnTexture, grain } from './textures';
import { interactables, useGame } from './store';

// The pieces a widget's look is built from: boxes, painted faces, a picture
// from the workspace, and the box the player aims at. A look is in its widget's
// folder (src/widgets/<type>/look.tsx) and builds its object from these.
//
// A widget's front faces +z. A wall widget has its origin on the wall, at the
// height it hangs; a floor widget on the floor; a table thing on the table's top.

/** What a widget's look is given. `p.widget` is the widget; `p.span` the wall faces it got. */
export type LookProps<B extends object = Record<string, unknown>> = { p: Placement & { widget: Widget<B> }; style: Style; source: Source; glow?: boolean };

/** The font small handwriting is set in: post-its, lists, notes. */
export const HAND = '"Helvetica Neue", Helvetica, Arial, sans-serif';

/**
 * Registers a widget so the player can look at it. Every look is wrapped in one.
 * What's aimed at is what the look draws, within a small margin (src/game/aim.ts);
 * `box` is no longer used and is kept so existing looks need no change.
 */
export function Interactable({ p, children }: { p: Placement; box?: { size: [number, number, number]; at: [number, number, number] }; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useEffect(() => {
    const g = ref.current!;
    interactables.set(p.widget.id, g);
    return () => {
      interactables.delete(p.widget.id);
    };
  }, [p.widget.id]);
  return (
    <group ref={ref} position={[p.x, p.y, p.z]} rotation={[0, p.rotY, 0]} userData={{ widgetId: p.widget.id }}>
      {children}
    </group>
  );
}

export function Box({ size, at, color, rot }: { size: [number, number, number]; at: [number, number, number]; color: string; rot?: [number, number, number] }) {
  return (
    <mesh position={at} rotation={rot} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshLambertMaterial color={color} />
    </mesh>
  );
}

/** A flat panel showing a texture, lit like everything else. */
export function Face({ size, at, map, rot, glow = 0 }: { size: [number, number]; at: [number, number, number]; map: THREE.Texture; rot?: [number, number, number]; glow?: number }) {
  return (
    <mesh position={at} rotation={rot} receiveShadow>
      <planeGeometry args={size} />
      <meshLambertMaterial map={map} emissive="#ffffff" emissiveMap={map} emissiveIntensity={glow} />
    </mesh>
  );
}

export function useTexture(make: () => THREE.Texture, deps: unknown[]): THREE.Texture {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const tex = useMemo(make, deps);
  useEffect(() => () => tex.dispose(), [tex]);
  return tex;
}

/** A small shape that turns and bobs above something that needs attention. */
export function Marker({ y, color }: { y: number; color: string }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    m.rotation.y = clock.elapsedTime * 1.6;
    m.position.y = y + Math.sin(clock.elapsedTime * 2.2) * 0.06;
  });
  return (
    <mesh ref={ref} position={[0, y, 0]} userData={{ aim: false }}>
      <octahedronGeometry args={[0.11, 0]} />
      <meshBasicMaterial color={color} />
    </mesh>
  );
}

/** An image from the workspace as a texture, fetched when the player first steps into the room it hangs in. */
export function usePicture(source: Source, image: string | undefined, zone: number): { pic: Picture | null; failed: boolean } {
  const here = useGame((s) => s.zone === zone);
  const [wanted, setWanted] = useState(false);
  const [pic, setPic] = useState<Picture | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (here) setWanted(true);
  }, [here]);
  useEffect(() => {
    if (!wanted || !image) return;
    let alive = true;
    setFailed(false);
    picture(source, image).then(
      (pp) => alive && setPic(pp),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [wanted, source, image]);
  return { pic, failed };
}

/** A square card with one big glyph on it: a deck's `Aa`, a quiz's `?`. */
export function glyphTexture(key: string, glyph: string, bg: string, fg: string): THREE.CanvasTexture {
  return drawnTexture(64, 64, key, (ctx, r, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = fg;
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 40px ${FONT}`;
    ctx.fillText(glyph, w / 2, h / 2 + 2);
    grain(ctx, r, w, h, 0.02);
  });
}
