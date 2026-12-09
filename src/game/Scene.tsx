import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Source } from '../source/types';
import { CELL, WALL_H, cellCentre, type Layout } from '../world/layout';
import { HALL_THEME, buildSurfaces } from './geometry';
import { player } from './store';
import { THEME, themeTextures } from './textures';
import { DoorSign, ThingView } from './things';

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
        return { key: `${s.theme}/${s.kind}`, geometry, map: themeTextures(s.theme)[s.kind] };
      }),
    [layout],
  );
  useEffect(() => () => meshes.forEach((m) => m.geometry.dispose()), [meshes]);
  return (
    <>
      {meshes.map((m) => (
        <mesh key={m.key} geometry={m.geometry}>
          <meshLambertMaterial map={m.map} />
        </mesh>
      ))}
    </>
  );
}

type LampSpec = { key: string; x: number; z: number; reach: number; power: number };

/** How many lamps give light at once. The count never changes, so the renderer never has to rebuild for it. */
const LIT = 8;
const LAMP_Y = 2.05;

/**
 * Lamps hang in every room and along the hall, but only the nearest few are
 * lit: a workspace with forty rooms costs the same to draw as one with four.
 * The lights are a fixed pool, handed each frame to the lamps nearest the player.
 */
function Lamps({ layout }: { layout: Layout }) {
  const lamps = useMemo(() => {
    const out: LampSpec[] = [];
    for (const p of layout.plans) {
      out.push({ key: `room-${p.zone}`, x: (p.x0 + p.w / 2) * CELL, z: (p.z0 + p.d / 2) * CELL, reach: Math.hypot(p.w, p.d) * CELL * 0.8 + 4, power: 2.1 + Math.sqrt(p.w * p.d) * 0.22 });
    }
    // Along the hall, one lamp every three cells.
    const hallRows: number[] = [];
    for (let cz = 0; cz < layout.rows; cz++) if (layout.zone[cz * layout.cols + 1] === 0) hallRows.push(cz);
    const z = ((hallRows[0] ?? 0) + hallRows.length / 2) * CELL;
    for (let cx = 2; cx < layout.cols - 1; cx += 3) out.push({ key: `hall-${cx}`, x: cellCentre(cx), z, reach: 12, power: 2.3 });
    return out;
  }, [layout]);

  const lights = useRef<Array<THREE.PointLight | null>>([]);
  const order = useMemo(() => lamps.map((_, i) => i), [lamps]);
  useFrame(() => {
    const d2 = (i: number) => (lamps[i]!.x - player.x) ** 2 + (lamps[i]!.z - player.z) ** 2;
    order.sort((a, b) => d2(a) - d2(b));
    for (let n = 0; n < LIT; n++) {
      const light = lights.current[n];
      if (!light) continue;
      const lamp = lamps[order[n]!];
      if (!lamp) {
        light.intensity = 0;
        continue;
      }
      light.position.set(lamp.x, LAMP_Y, lamp.z);
      light.distance = lamp.reach;
      // The farthest lit lamps fade out, so a lamp handing its light on is never seen to switch off.
      const fade = Math.max(0, Math.min(1, (30 - Math.sqrt(d2(order[n]!))) / 8));
      light.intensity = lamp.power * fade;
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
            <meshBasicMaterial color="#ffe2a8" />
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
        />
      ))}
    </>
  );
}

export function Scene({ layout, source }: { layout: Layout; source: Source }) {
  return (
    <>
      <color attach="background" args={[FOG]} />
      <fog attach="fog" args={[FOG, 7, 42]} />
      <ambientLight intensity={1.9} color="#ffeedb" />
      <Lamps layout={layout} />
      <Surfaces layout={layout} />
      {layout.plans.map((plan) => (
        <DoorSign key={plan.room.id} name={plan.room.name} pose={plan.sign} theme={THEME[plan.room.theme]} activeAt={plan.room.activeAt} />
      ))}
      {layout.placements.map((p) => (
        <ThingView key={p.thing.id} p={p} source={source} theme={THEME[p.zone === 0 ? HALL_THEME : layout.plans[p.zone - 1]!.room.theme]} />
      ))}
    </>
  );
}
