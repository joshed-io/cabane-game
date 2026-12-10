import { Suspense, lazy, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Source } from '../source/types';
import { CELL, PORCH_H, WALL_H, cellCentre, isYard, type Layout } from '../world/layout';
import { useVisitRowsOf } from '../ui/kit';
import { attentionOf } from '../world/schema';
import { DecorView } from './decor';
import { buildSurfaces } from './geometry';
import { Daylight, FOG, Inside, Lights, Outdoors, Sky, Yard, usePhase } from './outside';
import { DAYLIGHT, type Phase } from './sky';
import { player } from './store';
import { styleTextures } from './textures';
import { TableView } from './table';
import { DoorSign, WidgetView } from './widgets';

// Loaded only when asked for: the pixel looks never need it.
const Effects = lazy(() => import('./Effects'));

export { FOG };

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

type LampSpec = { key: string; x: number; z: number; reach: number; power: number; color: string; y?: number; kind?: 'ceiling' | 'porch' | 'post' };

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
/** A lamp post's height along the path. */
const POST_H = 2.5;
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
function Lamps({ layout, depth, phase }: { layout: Layout; depth: boolean; phase: Phase }) {
  const lamps = useMemo(() => {
    const out: LampSpec[] = [];
    for (const p of layout.plans) {
      const light = LIGHT[p.room.style.light];
      out.push({ key: `room-${p.zone}`, x: (p.x0 + p.w / 2) * CELL, z: (p.z0 + p.d / 2) * CELL, reach: Math.hypot(p.w, p.d) * CELL * 0.8 + 4, power: (2.1 + Math.sqrt(p.w * p.d) * 0.22) * light.k, color: light.color });
    }
    // Along the hall, one lamp every three cells.
    const { hall } = layout;
    const z = (hall.cz0 + hall.rows / 2) * CELL;
    for (let cx = hall.cx0 + 1; cx < hall.cx0 + hall.len; cx += 3) out.push({ key: `hall-${cx}`, x: cellCentre(cx), z, reach: 12, power: 2.3 * LIGHT[layout.styles[0]!.light].k, color: LIGHT[layout.styles[0]!.light].color });
    // Outside, the porch's lantern and the posts along the path: dimmer by day.
    const k = DAYLIGHT[phase].lampK;
    for (const l of layout.yard?.lamps ?? []) out.push({ key: `yard-${l.key}`, x: l.x, z: l.z, y: l.kind === 'porch' ? PORCH_H - 0.45 : POST_H - 0.2, reach: 11, power: 2.2 * k, color: '#ffd9a0', kind: l.kind });
    return out;
  }, [layout, phase]);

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
      light.position.set(lamp.x, lamp.y ?? LAMP_Y, lamp.z);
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
          {l.kind === 'post' ? (
            <mesh position={[0, POST_H / 2, 0]} castShadow>
              <boxGeometry args={[0.09, POST_H, 0.09]} />
              <meshLambertMaterial color="#26221e" />
            </mesh>
          ) : (
            <mesh position={[0, (l.kind === 'porch' ? PORCH_H + 0.1 : WALL_H) - 0.2, 0]}>
              <boxGeometry args={[0.03, 0.4, 0.03]} />
              <meshBasicMaterial color="#1c1612" />
            </mesh>
          )}
          <mesh position={[0, (l.kind === 'post' ? POST_H + 0.2 : l.kind === 'porch' ? PORCH_H + 0.1 : WALL_H) - 0.48, 0]}>
            <boxGeometry args={l.kind === 'post' ? [0.24, 0.3, 0.24] : [0.26, 0.2, 0.26]} />
            {depth && (!l.kind || l.kind === 'ceiling' || phase !== 'day') ? <meshBasicMaterial color={GLOW} toneMapped={false} /> : <meshBasicMaterial color={l.kind && l.kind !== 'ceiling' && phase === 'day' ? '#d8cfb8' : '#ffe2a8'} />}
          </mesh>
          {l.kind === 'post' && (
            <mesh position={[0, POST_H + 0.06, 0]}>
              <boxGeometry args={[0.34, 0.05, 0.34]} />
              <meshLambertMaterial color="#26221e" />
            </mesh>
          )}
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
  const { phase, now } = usePhase(layout.yard?.sky);
  // What was done in this visit puts a lantern out at once, not when the cabin next loads.
  const rowsOf = useVisitRowsOf(source);
  return (
    <>
      {layout.yard ? (
        <>
          <Daylight layout={layout} depth={depth} phase={phase} now={now} />
          <Outdoors layout={layout}>
            <Yard layout={layout} />
            <Lights layout={layout} phase={phase} glow={depth} rowsOf={rowsOf} />
          </Outdoors>
          <Sky layout={layout} phase={phase} now={now} glow={depth} />
        </>
      ) : (
        <>
          <color attach="background" args={[FOG]} />
          <fog attach="fog" args={[FOG, 7, 42]} />
          {/* With depth, less of the light comes from everywhere and more from the lamps: that is what gives a shadow something to take away. */}
          <ambientLight intensity={depth ? 1.45 : 1.9} color="#ffeedb" />
        </>
      )}
      <Lamps layout={layout} depth={depth} phase={phase} />
      <Surfaces layout={layout} />
      {layout.plans.map((plan) => (
        <DoorSign key={plan.room.id} name={plan.room.name} pose={plan.sign} style={plan.room.style} lit={plan.room.widgets.some((w) => attentionOf(w, rowsOf(w)) !== null)} glow={depth} />
      ))}
      {(['hall', 'rooms', 'yard'] as const).map((part) => {
        // The hall's things are always drawn. A room's are not from the yard, which sees none of them; the yard's only where it can be seen.
        const here = (zone: number) => (part === 'hall' ? zone === 0 : part === 'yard' ? isYard(layout, zone) : zone > 0 && !isYard(layout, zone));
        const things = (
          <>
            {layout.placements
              .filter((p) => here(p.zone))
              .map((p) => (
                <WidgetView key={p.widget.id} p={p} source={source} style={layout.styles[p.zone]!} glow={depth} />
              ))}
            {layout.tables
              .filter((t) => here(t.zone))
              .map((t) => (
                <TableView key={t.key} t={t} style={layout.styles[t.zone]!} />
              ))}
            {layout.props
              .filter((p) => here(p.zone))
              .map((p) => (
                <DecorView key={p.key} p={p} style={layout.styles[p.zone]!} glow={depth} phase={phase} />
              ))}
          </>
        );
        if (part === 'hall' || !layout.yard) return <group key={part}>{things}</group>;
        return part === 'yard' ? (
          <Outdoors key={part} layout={layout}>
            {things}
          </Outdoors>
        ) : (
          <Inside key={part} layout={layout}>
            {things}
          </Inside>
        );
      })}
      {depth && (
        <Suspense fallback={null}>
          <Effects />
        </Suspense>
      )}
    </>
  );
}
