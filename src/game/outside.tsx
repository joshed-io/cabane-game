import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { CELL, cellCentre, outdoorness, zoneAt, type Layout } from '../world/layout';
import type { SkyName } from '../world/outside';
import { buildOutside } from './house';
import type { Mesher } from './mesher';
import { DAYLIGHT, SKY_BANDS, paintDome, paintHills, phaseAt, sunDirection, type Phase } from './sky';
import { player } from './store';
import { canvasTexture, hash, outsideTextures } from './textures';
import { useTexture } from './parts';

// Outside: the yard, the house seen from it, the sky over it, and the light,
// which follows where the player stands. Inside, the rooms are lit by their
// lamps and a warm light from everywhere, in a dark fog; outside, by the sun or
// the moon and the sky, in a fog the colour of the horizon. Crossing the front
// door fades one into the other, and that one switch is what keeps the sun from
// lighting rooms through their walls in the pictures that have no shadows.

/** The colour the dark beyond the lamps fades to, inside. */
export const FOG = '#0d0a08';
const INSIDE = { fogNear: 7, fogFar: 42, ambient: '#ffeedb' } as const;
const OUTSIDE = { fogNear: 24, fogFar: 88 } as const;
/** How far the sky is drawn: inside the camera's 90 m. */
const DOME_R = 85;
const HILLS_R = 80;

/** The sky's phase, looked at again every minute while it follows the clock. */
export function usePhase(sky: SkyName | undefined): { phase: Phase; now: Date } {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (sky && sky !== 'clock') return;
    const t = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, [sky]);
  return { phase: phaseAt(sky, now), now };
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** The light, the fog and what's behind everything, by how far outside the player is. Replaces the room's fixed ones when there is a yard. */
export function Daylight({ layout, depth, phase, now }: { layout: Layout; depth: boolean; phase: Phase; now: Date }) {
  const sky = layout.yard?.sky;
  const { scene } = useThree();
  const ambient = useRef<THREE.AmbientLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const sun = useRef<THREE.DirectionalLight>(null);
  const d = DAYLIGHT[phase];
  const c = useMemo(
    () => ({ fogIn: new THREE.Color(FOG), fogOut: new THREE.Color(SKY_BANDS[phase][2]), ambIn: new THREE.Color(INSIDE.ambient), ambOut: new THREE.Color(d.ambient) }),
    [phase, d.ambient],
  );
  const dir = useMemo(() => sunDirection(phase, sky, now), [phase, sky, now]);
  const insideAmbient = depth ? 1.45 : 1.9;
  useFrame(() => {
    const t = smooth(outdoorness(layout, player.x, player.z));
    const fog = scene.fog as THREE.Fog | null;
    if (fog) {
      fog.color.lerpColors(c.fogIn, c.fogOut, t);
      fog.near = lerp(INSIDE.fogNear, OUTSIDE.fogNear, t);
      fog.far = lerp(INSIDE.fogFar, OUTSIDE.fogFar, t);
      if (scene.background instanceof THREE.Color) scene.background.copy(fog.color);
    }
    if (ambient.current) {
      ambient.current.intensity = lerp(insideAmbient, d.ambientI, t);
      ambient.current.color.lerpColors(c.ambIn, c.ambOut, t);
    }
    if (hemi.current) hemi.current.intensity = d.hemiI * t;
    const s = sun.current;
    if (s) {
      s.intensity = d.sunI * t;
      s.position.set(player.x + dir[0] * 60, dir[1] * 60, player.z + dir[2] * 60);
      s.target.position.set(player.x, 0, player.z);
      s.target.updateMatrixWorld();
    }
  });
  return (
    <>
      <color attach="background" args={[FOG]} />
      <fog attach="fog" args={[FOG, INSIDE.fogNear, INSIDE.fogFar]} />
      <ambientLight ref={ambient} intensity={insideAmbient} color={INSIDE.ambient} />
      <hemisphereLight ref={hemi} args={[d.sky, d.ground, 0]} />
      <directionalLight ref={sun} color={d.sun} intensity={0} />
    </>
  );
}

function geometryOf(m: Mesher): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(m.positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(m.normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(m.uvs, 2));
  if (m.colors.length) g.setAttribute('color', new THREE.Float32BufferAttribute(m.colors, 3));
  g.setIndex(m.indices);
  return g;
}

/** The yard and the house's outside: a few meshes, one per material. */
export function Yard({ layout }: { layout: Layout }) {
  const yard = layout.yard!;
  const tex = outsideTextures(yard.style);
  const pieces = useMemo(() => {
    const p = buildOutside(layout);
    if (!p) return null;
    return { ground: geometryOf(p.ground), path: geometryOf(p.path), porch: geometryOf(p.porch), walls: geometryOf(p.walls), roof: geometryOf(p.roof), plain: p.plain.empty ? null : geometryOf(p.plain) };
  }, [layout]);
  useEffect(
    () => () => {
      if (pieces) Object.values(pieces).forEach((g) => g?.dispose());
    },
    [pieces],
  );
  if (!pieces) return null;
  return (
    <>
      <mesh geometry={pieces.ground} receiveShadow>
        <meshLambertMaterial map={tex.ground} />
      </mesh>
      <mesh geometry={pieces.path} receiveShadow>
        <meshLambertMaterial map={tex.path} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} />
      </mesh>
      <mesh geometry={pieces.porch} castShadow receiveShadow>
        <meshLambertMaterial map={tex.porch} />
      </mesh>
      <mesh geometry={pieces.walls} castShadow receiveShadow>
        <meshLambertMaterial map={tex.walls} />
      </mesh>
      <mesh geometry={pieces.roof} castShadow receiveShadow>
        <meshLambertMaterial map={tex.roof} side={THREE.DoubleSide} />
      </mesh>
      {pieces.plain && (
        <mesh geometry={pieces.plain} castShadow receiveShadow>
          <meshLambertMaterial vertexColors />
        </mesh>
      )}
    </>
  );
}

/**
 * The sky: a dome painted by phase, hills round the horizon, and the sun or the
 * moon. It follows the camera, so it's always as far away. It's drawn only
 * outside, or from the hall near enough the front door to see out of it.
 */
export function Sky({ layout, phase, now, glow }: { layout: Layout; phase: Phase; now: Date; glow: boolean }) {
  const yard = layout.yard!;
  const group = useRef<THREE.Group>(null);
  const disc = useRef<THREE.Mesh>(null);
  const { camera } = useThree();
  const seed = hash(`${yard.style.key}:${layout.cols}x${layout.rows}`);
  const dome = useTexture(() => canvasTexture(1024, 512, seed, (ctx, r, w, h) => paintDome(ctx, r, w, h, phase), true, 0.5), [phase, seed]);
  const hills = useTexture(() => canvasTexture(512, 48, seed + 7, (ctx, r, w, h) => paintHills(ctx, r, w, h, phase), true), [phase, seed]);
  const dir = useMemo(() => sunDirection(phase, yard.sky, now), [phase, yard.sky, now]);
  const door = { x: yard.door.cx * CELL, z: cellCentre(yard.door.cz) };
  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const zone = zoneAt(layout, player.x, player.z);
    g.visible = zone === yard.zone || (zone === 0 && Math.hypot(player.x - door.x, player.z - door.z) < 40);
    g.position.set(camera.position.x, 0, camera.position.z);
    disc.current?.lookAt(camera.position);
  });
  const night = phase === 'night';
  const sunColour: [number, number, number] | string = glow ? (night ? [1.3, 1.35, 1.5] : phase === 'dusk' ? [2.2, 1.3, 0.6] : [2.2, 2.0, 1.6]) : night ? '#e8ecf5' : phase === 'dusk' ? '#ffc08a' : '#fff6dc';
  return (
    <group ref={group}>
      <mesh renderOrder={-10}>
        <sphereGeometry args={[DOME_R, 32, 16]} />
        <meshBasicMaterial map={dome} side={THREE.BackSide} fog={false} depthWrite={false} />
      </mesh>
      <mesh position={[0, 5.5, 0]}>
        <cylinderGeometry args={[HILLS_R, HILLS_R, 15, 64, 1, true]} />
        <meshBasicMaterial map={hills} side={THREE.BackSide} fog={false} alphaTest={0.5} />
      </mesh>
      <mesh ref={disc} position={[dir[0] * 83, dir[1] * 83, dir[2] * 83]} renderOrder={-8}>
        <circleGeometry args={[night ? 2.2 : phase === 'dusk' ? 4.2 : 3.2, 24]} />
        <meshBasicMaterial color={sunColour} fog={false} toneMapped={false} depthWrite={false} />
      </mesh>
    </group>
  );
}
