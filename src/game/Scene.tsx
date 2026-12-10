import { Suspense, lazy, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Source } from '../source/types';
import { CELL, WALL_H, cellCentre, type Layout } from '../world/layout';
import { attentionOf } from '../world/schema';
import { DecorView } from './decor';
import { buildSurfaces } from './geometry';
import { player } from './store';
import { styleTextures } from './textures';
import { TableView } from './table';
import { DoorSign, WidgetView } from './widgets';

// Loaded only when asked for: the pixel looks never need it.
const Effects = lazy(() => import('./Effects'));

export const FOG = '#0d0a08';

function Surfaces({ layout }: { layout: Layout }) {
  const meshes = useMemo(
    () =>
      buildSurfaces(layout).map((s) => {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(s.positions, 3));
        geometry.setAttribute('normal', new THREE.Float32BufferAttribute(s.normals, 3));
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute(s.uvs, 2));
        geometry.setIndex(s.indices);
        return { key: `${s.style.key}/${s.kind}`, geometry, map: styleTextures(s.style)[s.kind] };
      }),
    [layout],
  );
  useEffect(() => () => meshes.forEach((m) => m.geometry.dispose()), [meshes]);
  return (
    <>
      {meshes.map((m) => (
        <mesh key={m.key} geometry={m.geometry} castShadow receiveShadow>
          <meshLambertMaterial map={m.map} />
        </mesh>
      ))}
    </>
  );
}

type LampSpec = { key: string; x: number; z: number; reach: number; power: number; color: string };

/** What a style's `light` does to the lamps of its room: their colour, and how strong they are. */
const LIGHT = {
  warm: { color: '#ffd9a0', k: 1 },
  cool: { color: '#dfe8ff', k: 1 },
  bright: { color: '#fff0d4', k: 1.4 },
  dim: { color: '#ffc47e', k: 0.55 },
} as const;

/** How many lamps give light at once. The count never changes, so the renderer never has to rebuild for it. */
const LIT = 8;
const LAMP_Y = 2.05;
/** With depth on, how many of the nearest lamps cast shadows, and over what distance those shadows fade out. */
const SHADOWED = 2;
const SHADOW_FULL = 7;
const SHADOW_GONE = 12;
/** A lamp's shade, brighter than white when there's a bloom to pick it up. */
export const GLOW: [number, number, number] = [2.6, 1.8, 0.8];

/**
 * Lamps hang in every room and along the hall, but only the nearest few are
 * lit: a workspace with forty rooms costs the same to draw as one with four.
 * The lights are a fixed pool, handed each frame to the lamps nearest the player.
 */
function Lamps({ layout, depth }: { layout: Layout; depth: boolean }) {
  const lamps = useMemo(() => {
    const out: LampSpec[] = [];
    for (const p of layout.plans) {
      const light = LIGHT[p.room.style.light];
      out.push({ key: `room-${p.zone}`, x: (p.x0 + p.w / 2) * CELL, z: (p.z0 + p.d / 2) * CELL, reach: Math.hypot(p.w, p.d) * CELL * 0.8 + 4, power: (2.1 + Math.sqrt(p.w * p.d) * 0.22) * light.k, color: light.color });
    }
    // Along the hall, one lamp every three cells.
    const hallRows: number[] = [];
    for (let cz = 0; cz < layout.rows; cz++) if (layout.zone[cz * layout.cols + 1] === 0) hallRows.push(cz);
    const z = ((hallRows[0] ?? 0) + hallRows.length / 2) * CELL;
    for (let cx = 2; cx < layout.cols - 1; cx += 3) out.push({ key: `hall-${cx}`, x: cellCentre(cx), z, reach: 12, power: 2.3 * LIGHT[layout.styles[0]!.light].k, color: LIGHT[layout.styles[0]!.light].color });
    return out;
  }, [layout]);

  const lights = useRef<Array<THREE.PointLight | null>>([]);
  const order = useMemo(() => lamps.map((_, i) => i), [lamps]);
  // Which lamp each shadow was last drawn for. Nothing in a room moves, so a
  // shadow is drawn again only when its light moves to another lamp, and now
  // and then for whatever arrived late.
  const drawnFor = useRef<string[]>([]);
  const frame = useRef(0);
  useEffect(() => {
    drawnFor.current = [];
  }, [lamps]);
  useFrame(() => {
    const d2 = (i: number) => (lamps[i]!.x - player.x) ** 2 + (lamps[i]!.z - player.z) ** 2;
    order.sort((a, b) => d2(a) - d2(b));
    const stale = ++frame.current % 90 === 0;
    for (let n = 0; n < LIT; n++) {
      const light = lights.current[n];
      if (!light) continue;
      const lamp = lamps[order[n]!];
      if (!lamp) {
        light.intensity = 0;
        continue;
      }
      light.position.set(lamp.x, LAMP_Y, lamp.z);
      light.color.set(lamp.color);
      light.distance = lamp.reach;
      // The farthest lit lamps fade out, so a lamp handing its light on is never seen to switch off.
      const d = Math.sqrt(d2(order[n]!));
      const fade = Math.max(0, Math.min(1, (30 - d) / 8));
      light.intensity = lamp.power * fade * (depth ? 1.6 : 1);
      if (light.castShadow) {
        // Shadows fade with distance too, so one changing lamps is not seen to jump.
        light.shadow.intensity = Math.max(0, Math.min(1, (SHADOW_GONE - d) / (SHADOW_GONE - SHADOW_FULL)));
        if (stale || drawnFor.current[n] !== lamp.key) {
          drawnFor.current[n] = lamp.key;
          light.shadow.needsUpdate = true;
        }
      }
    }
  });

  return (
    <>
      {lamps.map((l) => (
        <group key={l.key} position={[l.x, 0, l.z]}>
          <mesh position={[0, WALL_H - 0.2, 0]}>
            <boxGeometry args={[0.03, 0.4, 0.03]} />
            <meshBasicMaterial color="#1c1612" />
          </mesh>
          <mesh position={[0, WALL_H - 0.48, 0]}>
            <boxGeometry args={[0.26, 0.2, 0.26]} />
            {depth ? <meshBasicMaterial color={GLOW} toneMapped={false} /> : <meshBasicMaterial color="#ffe2a8" />}
          </mesh>
        </group>
      ))}
      {Array.from({ length: LIT }, (_, n) => (
        <pointLight
          key={n}
          ref={(l) => {
            lights.current[n] = l;
          }}
          color="#ffd9a0"
          intensity={0}
          decay={1.15}
          castShadow={depth && n < SHADOWED}
          shadow-mapSize={[1024, 1024]}
          shadow-camera-near={0.1}
          shadow-camera-far={30}
          shadow-bias={-0.004}
          shadow-normalBias={0.03}
          shadow-radius={3}
          shadow-autoUpdate={false}
        />
      ))}
    </>
  );
}

/**
 * `depth` adds what makes a room read as a space: shadows from the nearest
 * lamps, shading where surfaces meet, and a glow around each lamp.
 */
export function Scene({ layout, source, depth = false }: { layout: Layout; source: Source; depth?: boolean }) {
  return (
    <>
      <color attach="background" args={[FOG]} />
      <fog attach="fog" args={[FOG, 7, 42]} />
      {/* With depth, less of the light comes from everywhere and more from the lamps: that is what gives a shadow something to take away. */}
      <ambientLight intensity={depth ? 1.45 : 1.9} color="#ffeedb" />
      <Lamps layout={layout} depth={depth} />
      <Surfaces layout={layout} />
      {layout.plans.map((plan) => (
        <DoorSign key={plan.room.id} name={plan.room.name} pose={plan.sign} style={plan.room.style} lit={plan.room.widgets.some((w) => attentionOf(w) !== null)} glow={depth} />
      ))}
      {layout.placements.map((p) => (
        <WidgetView key={p.widget.id} p={p} source={source} style={layout.styles[p.zone]!} glow={depth} />
      ))}
      {layout.tables.map((t) => (
        <TableView key={t.key} t={t} style={layout.styles[t.zone]!} />
      ))}
      {layout.props.map((p) => (
        <DecorView key={p.key} p={p} style={layout.styles[p.zone]!} glow={depth} />
      ))}
      {depth && (
        <Suspense fallback={null}>
          <Effects />
        </Suspense>
      )}
    </>
  );
}
