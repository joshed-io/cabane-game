import { Component, type ReactNode, Suspense, lazy, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Source } from '../source/types';
import { CELL, PORCH_H, WALL_H, cellCentre, type Layout } from '../world/layout';

import { attentionOf } from '../world/schema';
import { DecorView } from './decor';
import { buildSurfaces } from './geometry';
import { Daylight, FOG, Lights, Outdoors, Sky, Yard, usePhase } from './outside';
import { Bake, Box, Markers } from './parts';
import { Inside, Item, Rooms, shadowsStale } from './rooms';
import { DAYLIGHT, type Phase } from './sky';
import { game, player, useGame } from './store';
import { styleTextures } from './textures';
import { TableView } from './table';
import { DoorSigns, WidgetView } from './widgets';

// Loaded only when asked for: the pixel looks never need it.
const Effects = lazy(() => import('./Effects'));

export { FOG };

const Showroom = lazy(() => import('./showroom/Showroom'));

class AssetBoundary extends Component<{ children: ReactNode; fallback: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { game.set({ showroom: 'failed' }); }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

export type SurfaceMesh = { kind: import('./geometry').SurfaceKind; key: string; geometry: THREE.BufferGeometry; map: THREE.Texture };

/** Walls, floors and ceilings, one mesh per zone, style and kind, by zone. Built once for the layout; `Surfaces` draws one zone's. */
function useSurfaces(layout: Layout): Map<number, SurfaceMesh[]> {
  const all = useMemo(() => {
    const byZone = new Map<number, SurfaceMesh[]>();
    for (const s of buildSurfaces(layout)) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(s.positions, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(s.normals, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(s.uvs, 2));
      geometry.setIndex(s.indices);
      const list = byZone.get(s.zone) ?? [];
      list.push({ kind: s.kind, key: `${s.style.key}/${s.kind}`, geometry, map: styleTextures(s.style)[s.kind] });
      byZone.set(s.zone, list);
    }
    return byZone;
  }, [layout.floor]);
  useEffect(() => () => all.forEach((list) => list.forEach((m) => m.geometry.dispose())), [all]);
  return all;
}

function Surfaces({ meshes = [] }: { meshes?: SurfaceMesh[] }) {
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

type LampSpec = {
  key: string;
  x: number;
  z: number;
  reach: number;
  power: number;
  color: string;
  y?: number;
  kind?: 'ceiling' | 'porch' | 'post';
};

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
 * lit: a world with forty rooms costs the same to draw as one with four.
 * The lights are a fixed pool, handed each frame to the lamps nearest the player.
 */
function Lamps({ layout, depth, phase }: { layout: Layout; depth: boolean; phase: Phase }) {
  const lamps = useMemo(() => {
    const out: LampSpec[] = [];
    for (const p of layout.plans) {
      const light = LIGHT[p.room.style.light];
      out.push({
        key: `room-${p.zone}`,
        x: (p.x0 + p.w / 2) * CELL,
        z: (p.z0 + p.d / 2) * CELL,
        reach: Math.hypot(p.w, p.d) * CELL * 0.8 + 4,
        power: (2.1 + Math.sqrt(p.w * p.d) * 0.22) * light.k,
        color: light.color,
      });
    }
    // Along the hall, one lamp every three cells.
    const { hall } = layout;
    const z = (hall.cz0 + hall.rows / 2) * CELL;
    for (let cx = hall.cx0 + 1; cx < hall.cx0 + hall.len; cx += 3)
      out.push({
        key: `hall-${cx}`,
        x: cellCentre(cx),
        z,
        reach: 12,
        power: 2.3 * LIGHT[layout.styles[0]!.light].k,
        color: LIGHT[layout.styles[0]!.light].color,
      });
    // Outside, the porch's lantern and the posts along the path: dimmer by day.
    const k = DAYLIGHT[phase].lampK;
    for (const l of layout.yard?.lamps ?? [])
      out.push({
        key: `yard-${l.key}`,
        x: l.x,
        z: l.z,
        y: l.kind === 'porch' ? PORCH_H - 0.45 : POST_H - 0.2,
        reach: 11,
        power: 2.2 * k,
        color: '#ffd9a0',
        kind: l.kind,
      });
    return out;
  }, [layout.floor, phase]);

  const lights = useRef<Array<THREE.PointLight | null>>([]);
  const order = useMemo(() => lamps.map((_, i) => i), [lamps]);
  // Which lamp each shadow was last drawn for. Nothing in a room moves, so a
  // shadow is drawn again only when its light moves to another lamp, and now
  // and then for whatever arrived late.
  const drawnFor = useRef<string[]>([]);
  const frame = useRef(0);
  const lastDrawn = useRef(0);
  useEffect(() => {
    drawnFor.current = [];
  }, [lamps]);
  useFrame(() => {
    const d2 = (i: number) => (lamps[i]!.x - player.x) ** 2 + (lamps[i]!.z - player.z) ** 2;
    order.sort((a, b) => d2(a) - d2(b));
    // Every 90 frames anyway, and sooner (at most every 15) when something came into view that cast no shadow while hidden (rooms.tsx).
    const n0 = ++frame.current;
    const stale = n0 - lastDrawn.current >= 90 || (shadowsStale.pending && n0 - lastDrawn.current >= 15);
    if (stale) {
      lastDrawn.current = n0;
      shadowsStale.pending = false;
    }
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
      {/* Every lamp's post, rod and shade, in the whole cabin, is one bake: two draws. */}
      <Bake>
        {lamps.map((l) => {
          const post = l.kind === 'post';
          const top = post ? POST_H + 0.2 : l.kind === 'porch' ? PORCH_H + 0.1 : WALL_H;
          const lit = depth && (!l.kind || l.kind === 'ceiling' || phase !== 'day');
          return (
            <group key={l.key} position={[l.x, 0, l.z]}>
              {post ? (
                <Box size={[0.09, POST_H, 0.09]} at={[0, POST_H / 2, 0]} color="#26221e" />
              ) : (
                <Box unlit size={[0.03, 0.4, 0.03]} at={[0, top - 0.2, 0]} color="#1c1612" />
              )}
              <Box
                unlit
                size={post ? [0.24, 0.3, 0.24] : [0.26, 0.2, 0.26]}
                at={[0, top - 0.48, 0]}
                color={lit ? GLOW : l.kind && l.kind !== 'ceiling' && phase === 'day' ? '#d8cfb8' : '#ffe2a8'}
              />
              {post && <Box size={[0.34, 0.05, 0.34]} at={[0, POST_H + 0.06, 0]} color="#26221e" />}
            </group>
          );
        })}
      </Bake>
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
 * What's in one zone: each widget, culled by itself (`Item`), and the zone's
 * tables and decor, baked together into a mesh or two.
 */
function Things({
  layout,
  zone,
  source,
  depth,
  phase,
  surfaces,
}: {
  layout: Layout;
  zone: number;
  source: Source;
  depth: boolean;
  phase: Phase;
  surfaces: Map<number, SurfaceMesh[]>;
}) {
  const style = layout.styles[zone]!;
  const enabled = useGame(s => s.showroom !== 'off');
  const preview = source.id === 'library' && layout.plans[zone - 1]?.room.name === 'bench' && enabled;
  const bench = preview ? layout.props.find(p => p.zone === zone && p.decor.type === 'bench') : undefined;
  const painted = (
    <>
      <Surfaces meshes={surfaces.get(zone)} />
      {bench && <Inside><Bake><DecorView p={bench} style={style} glow={depth} phase={phase} /></Bake></Inside>}
    </>
  );
  return (
    <>
      {preview ? (
        <AssetBoundary fallback={painted}>
          <Suspense fallback={painted}>
            <Showroom meshes={surfaces.get(zone) ?? []} bench={bench} />
          </Suspense>
        </AssetBoundary>
      ) : painted}
      {layout.placements
        .filter((p) => p.zone === zone && (p.widget.flag || (!p.widget.decor && p.widget.type !== 'table')))
        .map((p) => (
          <Item key={p.widget.id} x={p.x} z={p.z} r={1.4 * p.widget.place.size}>
            <WidgetView p={p} source={source} style={layout.styles[p.zone]!} glow={depth} />
          </Item>
        ))}
      <Inside>
        <Bake>
          {zone === 0 &&
            layout.placements
              .filter((p) => p.zone === 0 && p.widget.place.surface === 'back')
              .map((p) => (
                <group key={'post-' + p.widget.id} position={[p.x + 0.09, 0, p.z]}>
                  <Box size={[0.1, p.y, 0.1]} at={[0, p.y / 2, 0]} color={style.wood} />
                  <Box size={[0.35, 0.08, 0.45]} at={[0, 0.04, 0]} color={style.trim} />
                </group>
              ))}
          {layout.tables
            .filter((t) => t.zone === zone)
            .map((t) => (
              <TableView key={t.key} t={t} style={style} />
            ))}
          {layout.props
            .filter((p) => p.zone === zone && p !== bench)
            .map((p) => (
              <DecorView key={p.key} p={p} style={style} glow={depth} phase={phase} />
            ))}
        </Bake>
      </Inside>
    </>
  );
}

/**
 * `depth` adds what makes a room read as a space: shadows from the nearest
 * lamps, shading where surfaces meet, and a glow around each lamp.
 */
export function Scene({ layout, source, depth = false }: { layout: Layout; source: Source; depth?: boolean }) {
  const { phase, now } = usePhase(layout.yard?.sky);

  const surfaces = useSurfaces(layout);
  return (
    <>
      {layout.yard ? (
        <>
          <Daylight layout={layout} depth={depth} phase={phase} now={now} />
          <Outdoors layout={layout}>
            <Yard layout={layout} />
            <Lights layout={layout} phase={phase} glow={depth} />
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
      <Markers />
      <DoorSigns plans={layout.plans} lit={(plan) => plan.room.widgets.some((w) => attentionOf(w) !== null)} glow={depth} />
      {/* The hall's things are always drawn; the yard's only where it can be seen; a room's only when the player is in it or sees in through its door (rooms.tsx). */}
      <group>
        <Things layout={layout} zone={0} source={source} depth={depth} phase={phase} surfaces={surfaces} />
      </group>
      {layout.yard && (
        <Outdoors layout={layout}>
          <Things layout={layout} zone={layout.yard.zone} source={source} depth={depth} phase={phase} surfaces={surfaces} />
        </Outdoors>
      )}
      <Rooms layout={layout}>
        {(zone) => <Things layout={layout} zone={zone} source={source} depth={depth} phase={phase} surfaces={surfaces} />}
      </Rooms>
      {depth && (
        <Suspense fallback={null}>
          <Effects />
        </Suspense>
      )}
    </>
  );
}
