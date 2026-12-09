import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Source } from '../source/types';
import { CELL, WALL_H, cellCentre, type Layout } from '../world/layout';
import { HALL_THEME, buildSurfaces } from './geometry';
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

/** A lamp hanging from the ceiling: the bulb you see, and the light it gives. */
function Lamp({ x, z, reach, power }: { x: number; z: number; reach: number; power: number }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, WALL_H - 0.2, 0]}>
        <boxGeometry args={[0.03, 0.4, 0.03]} />
        <meshBasicMaterial color="#1c1612" />
      </mesh>
      <mesh position={[0, WALL_H - 0.48, 0]}>
        <boxGeometry args={[0.26, 0.2, 0.26]} />
        <meshBasicMaterial color="#ffe2a8" />
      </mesh>
      <pointLight position={[0, WALL_H - 0.7, 0]} color="#ffd9a0" intensity={power} distance={reach} decay={1.4} />
    </group>
  );
}

function Lamps({ layout }: { layout: Layout }) {
  const lamps = useMemo(() => {
    const out: Array<{ key: string; x: number; z: number; reach: number; power: number }> = [];
    for (const p of layout.plans) {
      const reach = Math.hypot(p.w, p.d) * CELL * 0.75 + 3;
      out.push({ key: `room-${p.zone}`, x: (p.x0 + p.w / 2) * CELL, z: (p.z0 + p.d / 2) * CELL, reach, power: 9 + p.w * p.d * 0.5 });
    }
    // Along the hall, one lamp every three cells.
    const hallRows: number[] = [];
    for (let cz = 0; cz < layout.rows; cz++) if (layout.zone[cz * layout.cols + 1] === 0) hallRows.push(cz);
    const z = ((hallRows[0] ?? 0) + hallRows.length / 2) * CELL;
    for (let cx = 2; cx < layout.cols - 1; cx += 3) out.push({ key: `hall-${cx}`, x: cellCentre(cx), z, reach: 11, power: 9 });
    return out;
  }, [layout]);
  return (
    <>
      {lamps.map(({ key, ...l }) => (
        <Lamp key={key} {...l} />
      ))}
    </>
  );
}

export function Scene({ layout, source }: { layout: Layout; source: Source }) {
  return (
    <>
      <color attach="background" args={[FOG]} />
      <fog attach="fog" args={[FOG, 7, 42]} />
      <ambientLight intensity={0.85} color="#ffe9cf" />
      <Lamps layout={layout} />
      <Surfaces layout={layout} />
      {layout.plans.map((plan) => (
        <DoorSign key={plan.room.id} name={plan.room.name} pose={plan.sign} theme={THEME[plan.room.theme]} />
      ))}
      {layout.placements.map((p) => (
        <ThingView key={p.thing.id} p={p} source={source} theme={THEME[p.zone === 0 ? HALL_THEME : layout.plans[p.zone - 1]!.room.theme]} />
      ))}
    </>
  );
}
