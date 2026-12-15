import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { CELL, DOOR_H, cellCentre, outdoorness, zoneAt, type Layout } from '../world/layout';
import type { SkyName } from '../world/outside';
import { attentionOf, type Widget } from '../world/schema';

import { buildOutside, doorLantern } from './house';
import type { Mesher } from './mesher';
import { DAYLIGHT, SKY_BANDS, paintDome, paintHills, phaseAt, sunDirection, type Phase } from './sky';
import { player } from './store';
import { canvasTexture, hash, outsideTextures } from './textures';
import { Bake, Box, Marker, useTexture } from './parts';
import { culled } from './rooms';
import { ATTENTION } from './widgets';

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
    () => ({
      fogIn: new THREE.Color(FOG),
      fogOut: new THREE.Color(SKY_BANDS[phase][2]),
      ambIn: new THREE.Color(INSIDE.ambient),
      ambOut: new THREE.Color(d.ambient),
    }),
    [phase, d.ambient],
  );
  const dir = useMemo(() => sunDirection(phase, sky, now), [phase, sky, now]);
  const insideAmbient = depth ? 1.45 : 1.9;
  useFrame(() => {
    const t = smooth(outdoorness(layout, player.x, player.z));
    const fog = scene.fog as THREE.Fog | null;
    if (fog) {
      // Spawn is already in the daylight transition. Indoors, only blend in
      // horizon fog while looking west toward the door. Ease through the
      // turn to keep oblique views down the east-going hall dark too.
      const west = Math.sin(player.yaw);
      const inYard = zoneAt(layout, player.x, player.z) === layout.yard!.zone;
      const horizon = inYard ? 1 : t * smooth(Math.min(1, Math.max(0, west * 2)));
      fog.color.lerpColors(c.fogIn, c.fogOut, horizon);
      fog.near = lerp(INSIDE.fogNear, OUTSIDE.fogNear, horizon);
      fog.far = lerp(INSIDE.fogFar, OUTSIDE.fogFar, horizon);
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

/** True where the yard can be seen from: in it, or in the hall near enough the front door to see out. */
function seesOut(layout: Layout): boolean {
  const yard = layout.yard;
  if (!yard) return false;
  const zone = zoneAt(layout, player.x, player.z);
  return zone === yard.zone || (zone === 0 && Math.hypot(player.x - yard.door.cx * CELL, player.z - cellCentre(yard.door.cz)) < 40);
}

/** What's drawn only when the yard can be seen. Its pieces are big and many: from a room, none of it is drawn. */
export function Outdoors({ layout, children }: { layout: Layout; children: ReactNode }) {
  const g = useRef<THREE.Group>(null);
  useFrame(() => {
    if (g.current) g.current.visible = seesOut(layout);
  });
  return (
    <group
      ref={(o) => {
        g.current = o;
        culled(o);
      }}
    >
      {children}
    </group>
  );
}

/** Never in the way of the centre square, and never tested for it: the ground, the fence, the trees, the sky. */
const NO_AIM = { userData: { aim: false }, raycast: () => null } as const;

/** The yard and the house's outside: a few meshes, one per material. */
export function Yard({ layout }: { layout: Layout }) {
  const yard = layout.yard!;
  const tex = outsideTextures(yard.style);
  const pieces = useMemo(() => {
    const p = buildOutside(layout);
    if (!p) return null;
    return {
      ground: geometryOf(p.ground),
      path: geometryOf(p.path),
      porch: geometryOf(p.porch),
      walls: geometryOf(p.walls),
      roof: geometryOf(p.roof),
      plain: p.plain.empty ? null : geometryOf(p.plain),
    };
  }, [layout.yard]);
  useEffect(
    () => () => {
      if (pieces) Object.values(pieces).forEach((g) => g?.dispose());
    },
    [pieces],
  );
  if (!pieces) return null;
  return (
    <>
      <mesh geometry={pieces.ground} receiveShadow {...NO_AIM}>
        <meshLambertMaterial map={tex.ground} />
      </mesh>
      <mesh geometry={pieces.path} receiveShadow {...NO_AIM}>
        <meshLambertMaterial map={tex.path} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} />
      </mesh>
      <mesh geometry={pieces.porch} castShadow receiveShadow {...NO_AIM}>
        <meshLambertMaterial map={tex.porch} />
      </mesh>
      <mesh geometry={pieces.walls} castShadow receiveShadow>
        <meshLambertMaterial map={tex.walls} />
      </mesh>
      <mesh geometry={pieces.roof} castShadow receiveShadow>
        <meshLambertMaterial map={tex.roof} side={THREE.DoubleSide} />
      </mesh>
      {pieces.plain && (
        <mesh geometry={pieces.plain} castShadow receiveShadow {...NO_AIM}>
          <meshLambertMaterial vertexColors />
        </mesh>
      )}
    </>
  );
}

/**
 * What's flagged inside, seen from outside: each room's window on the house
 * glows when something in the room needs attention, with a marker in front of
 * it; and the lantern by the front door is lit when anything inside does.
 * Otherwise a window is dark glass by day and dimly warm at night.
 */
export function Lights({ layout, phase, glow }: { layout: Layout; phase: Phase; glow: boolean }) {
  const yard = layout.yard!;
  const lantern = doorLantern(yard);
  const warm = phase !== 'day';

  const flagged = (w: Widget) => attentionOf(w) !== null;
  const windows = yard.windows.map((w) => ({ ...w, lit: layout.plans[w.zone - 1]!.room.widgets.some(flagged) }));
  const lanternLit = layout.placements.some((p) => p.zone !== yard.zone && flagged(p.widget));
  return (
    <Bake>
      {windows.map((w) => (
        <group key={w.zone} position={[w.x, 0, w.z]} rotation={[0, w.rotY, 0]}>
          {/* A pane as thin as paper: every window is one bake with the others. */}
          <Box
            unlit={w.lit || warm}
            size={[1.2, 1.4, 0.002]}
            at={[0, 1.75, 0.03]}
            color={w.lit ? (glow ? [2.0, 1.5, 0.6] : '#ffd36e') : warm ? (phase === 'night' ? '#9c7442' : '#6e5a48') : '#3b4a58'}
          />
          {w.lit && (
            <group position={[0, 0, 0.7]}>
              <Marker y={2.85} color={ATTENTION} />
            </group>
          )}
        </group>
      ))}
      <Box
        unlit
        size={[0.18, 0.26, 0.18]}
        at={[lantern.x, lantern.y, lantern.z]}
        color={lanternLit && glow ? [2.0, 1.35, 0.3] : lanternLit ? '#ffd24a' : '#3d3329'}
      />
    </Bake>
  );
}

/** How far past the front door's opening its mask reaches, in metres: it lies in the house's wall, so the lap is never seen. */
const DOOR_LAP = 0.3;

/**
 * The sky: a dome painted by phase, hills round the horizon, and the sun or the
 * moon. It follows the camera, so it's always as far away. It's drawn only
 * outside, or from the hall near enough the front door to see out of it.
 *
 * The fog doesn't cover it, so it's kept to where it can really be seen: from
 * the hall, only through the front door, and from the yard, everywhere but
 * through it. The front door's opening is marked in the stencil first, and the
 * sky is drawn inside the mark or outside it. Anything else a far, fogged room
 * leaves uncovered (a room the fog hides, a hairline seam in a wall seen edge-on)
 * then shows the background, which is the fog's own colour.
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
  const mask = useRef<THREE.Mesh>(null);
  const skyMaterials = useRef<THREE.Material[]>([]);
  useFrame(() => {
    const g = group.current;
    if (!g) return;
    g.visible = seesOut(layout);
    if (mask.current) mask.current.visible = g.visible;
    g.position.set(camera.position.x, 0, camera.position.z);
    disc.current?.lookAt(camera.position);
    const out = zoneAt(layout, player.x, player.z) === yard.zone;
    for (const m of skyMaterials.current) m.stencilFunc = out ? THREE.NotEqualStencilFunc : THREE.EqualStencilFunc;
  });
  const sky = (m: THREE.Material | null) => {
    if (m && !skyMaterials.current.includes(m)) skyMaterials.current.push(m);
  };
  const door = { x: yard.door.cx * CELL, z: cellCentre(yard.door.cz) };
  const night = phase === 'night';
  const sunColour: [number, number, number] | string = glow
    ? night
      ? [1.3, 1.35, 1.5]
      : phase === 'dusk'
        ? [2.2, 1.3, 0.6]
        : [2.2, 2.0, 1.6]
    : night
      ? '#e8ecf5'
      : phase === 'dusk'
        ? '#ffc08a'
        : '#fff6dc';
  const STENCIL = {
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: THREE.EqualStencilFunc,
    stencilFail: THREE.KeepStencilOp,
    stencilZFail: THREE.KeepStencilOp,
    stencilZPass: THREE.KeepStencilOp,
  } as const;
  return (
    <>
      {/* The front door's opening, marked in the stencil before anything else is drawn; nothing of it is seen. */}
      <mesh
        ref={mask}
        position={[door.x, (DOOR_H + DOOR_LAP) / 2, door.z]}
        rotation={[0, Math.PI / 2, 0]}
        renderOrder={-20}
        frustumCulled={false}
        {...NO_AIM}
      >
        <planeGeometry args={[CELL + 2 * DOOR_LAP, DOOR_H + DOOR_LAP]} />
        <meshBasicMaterial
          side={THREE.DoubleSide}
          colorWrite={false}
          depthWrite={false}
          depthTest={false}
          fog={false}
          stencilWrite
          stencilRef={1}
          stencilFunc={THREE.AlwaysStencilFunc}
          stencilZPass={THREE.ReplaceStencilOp}
        />
      </mesh>
      <group ref={group}>
        <mesh renderOrder={-10} {...NO_AIM}>
          <sphereGeometry args={[DOME_R, 32, 16]} />
          <meshBasicMaterial ref={sky} map={dome} side={THREE.BackSide} fog={false} depthWrite={false} {...STENCIL} />
        </mesh>
        <mesh position={[0, 5.5, 0]} {...NO_AIM}>
          <cylinderGeometry args={[HILLS_R, HILLS_R, 15, 64, 1, true]} />
          <meshBasicMaterial ref={sky} map={hills} side={THREE.BackSide} fog={false} alphaTest={0.5} {...STENCIL} />
        </mesh>
        <mesh ref={disc} position={[dir[0] * 83, dir[1] * 83, dir[2] * 83]} renderOrder={-8} {...NO_AIM}>
          <circleGeometry args={[night ? 2.2 : phase === 'dusk' ? 4.2 : 3.2, 24]} />
          <meshBasicMaterial ref={sky} color={sunColour} fog={false} toneMapped={false} depthWrite={false} {...STENCIL} />
        </mesh>
      </group>
    </>
  );
}
