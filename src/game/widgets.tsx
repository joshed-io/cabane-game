import { memo, useEffect, useMemo, type ComponentType } from 'react';
import * as THREE from 'three';
const folderOf = (key: string) => key.split('/').at(-2)!;
import { attentionOf } from '../world/schema';
import type { RoomPlan } from '../world/layout';
import { Mesher, type V3 } from './mesher';
import { Bake, Box, Marker, type LookProps } from './parts';
import { textAtlas } from './textures';

// What each widget looks like is in its own folder, src/widgets/<type>/look.tsx,
// found here by itself. This file draws whichever one a placement names, and
// over it what every widget can have: the marker for something that needs attention.

const looks = import.meta.glob<{ default: ComponentType<LookProps<any>> }>('../widgets/*/look.tsx', { eager: true });
const LOOK = new Map(Object.entries(looks).map(([key, mod]) => [folderOf(key), mod.default]));

/** The colour of the marker over anything that needs attention, and of a lit lantern's glow. */
export const ATTENTION = '#ff8a5c';

function ViewOf(props: LookProps) {
  const { p } = props;
  const View = LOOK.get(p.widget.type);
  const flagged = attentionOf(p.widget) !== null;
  return (
    <>
      {View && <View {...props} />}
      {flagged && (
        <group position={[p.x, p.y, p.z]} rotation={[0, p.rotY, 0]}>
          <Marker y={(p.mount === 'wall' ? Math.max(0.8, (p.footprint?.[1] ?? 1) / 2 + 0.2) : 0.65) * p.widget.place.size} color={ATTENTION} />
        </group>
      )}
    </>
  );
}

/** How many door signs share one lettered texture: 8 rows of 4, which stays within 4096 pixels in Smooth. */
const SIGNS_PER_ATLAS = 32;

/**
 * Each room's name above its door, and a lantern beside it that's lit when
 * something in the room needs attention. However many rooms there are, the
 * boards, brackets and lanterns are one bake and the names one lettered texture
 * for every 32 rooms: a long hall is a handful of draws.
 */
export function DoorSigns({ plans, lit, glow = false }: { plans: RoomPlan[]; lit: (plan: RoomPlan) => boolean; glow?: boolean }) {
  return (
    <>
      <Bake>
        {plans.map((plan) => {
          const pose = plan.sign;
          const on = lit(plan);
          return (
            <group key={plan.room.id} position={[pose.x, 0, pose.z]} rotation={[0, pose.rotY, 0]}>
              <Box size={[1.7, 0.42, 0.05]} at={[0, pose.y, 0.02]} color={plan.room.style.wood} />
              <Box size={[0.04, 0.04, 0.2]} at={[1.2, 2.0, 0.1]} color="#1c1612" />
              <Box
                unlit
                size={[0.16, 0.22, 0.16]}
                at={[1.2, 1.86, 0.2]}
                color={on && glow ? [2.0, 1.35, 0.3] : on ? '#ffd24a' : '#3d3329'}
              />
            </group>
          );
        })}
      </Bake>
      {Array.from({ length: Math.ceil(plans.length / SIGNS_PER_ATLAS) }, (_, k) => (
        <SignNames key={k} plans={plans.slice(k * SIGNS_PER_ATLAS, (k + 1) * SIGNS_PER_ATLAS)} />
      ))}
    </>
  );
}

/** Up to 32 rooms' names: one texture, one mesh of quads. */
function SignNames({ plans }: { plans: RoomPlan[] }) {
  const key = plans.map((p) => `${p.room.name}\u0000${p.room.style.accent}`).join('\u0001');
  const atlas = useMemo(
    () =>
      textAtlas(
        plans.map((p) => ({ text: p.room.name.toUpperCase(), bg: '#241a12', fg: '#f1dfb6', size: 30, border: p.room.style.accent })),
        256,
        56,
      ),
    [key],
  );
  useEffect(() => () => atlas.tex.dispose(), [atlas]);
  const geometry = useMemo(() => {
    const m = new Mesher();
    plans.forEach((plan, i) => {
      const { x, y, z, rotY } = plan.sign;
      const cos = Math.cos(rotY);
      const sin = Math.sin(rotY);
      // The board's face, 1.6 by 0.35, just in front of it: as the sign's own `Face` was.
      const at = (u: number, v: number): V3 => [x + u * cos + 0.05 * sin, y + v, z - u * sin + 0.05 * cos];
      const [u0, v0, u1, v1] = atlas.cells[i]!;
      m.quad(
        [at(-0.8, -0.175), at(0.8, -0.175), at(0.8, 0.175), at(-0.8, 0.175)],
        [sin, 0, cos],
        [
          [u0, v0],
          [u1, v0],
          [u1, v1],
          [u0, v1],
        ],
      );
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(m.positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(m.normals, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(m.uvs, 2));
    g.setIndex(m.indices);
    return g;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plans, atlas]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} receiveShadow>
      <meshLambertMaterial map={atlas.tex} emissive="#ffffff" emissiveMap={atlas.tex} emissiveIntensity={0.3} />
    </mesh>
  );
}
export const WidgetView = memo(
  ViewOf,
  (a, b) =>
    a.p.widget === b.p.widget &&
    a.p.footprint === b.p.footprint &&
    a.p.x === b.p.x &&
    a.p.z === b.p.z &&
    a.p.rotY === b.p.rotY &&
    a.p.zone === b.p.zone &&
    a.style.key === b.style.key &&
    a.glow === b.glow,
);
