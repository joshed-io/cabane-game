import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Vector3, DoubleSide, type Group, type MeshBasicMaterial } from 'three';
import { kinds } from '../../shared/kinds.mjs';
import { sheet } from '../../shared/space.mjs';
import { explain } from '../account/api';
import type { Source } from '../source/types';
import { aimPlace } from '../world/build';
import type { Layout } from '../world/layout';
import type { Widget } from '../world/schema';
import { playEffect } from './audio';
import { game, ghost, paused, useGame } from './store';

export function take(kind: string, widget?: Widget) {
  const { size = 1, turn = 0 } = widget?.place ?? {};
  game.set({ hand: { kind, size, turn, id: widget?.id }, target: null, open: null, catalogue: false, issue: '', reason: 'Aim to place' });
  playEffect('lift');
}

export function buildKey(code: string, repeat: boolean, source: Source) {
  const { hand, saving, target } = game.get();
  if (hand && code === 'Escape') {
    if (!repeat) game.set({ hand: null, issue: '', reason: '' });
    return true;
  }
  if (saving) return false;
  if (!hand) {
    if (code === 'KeyG' && target && !repeat) take(target.kind, target);
    else return false;
  } else if (code === 'KeyG') {
    if (!repeat) void drop(source);
  } else if (code === 'KeyR') {
    if (!repeat && kinds[hand.kind]!.surfaces.includes('floor')) game.set({ hand: { ...hand, turn: (hand.turn + 1) % 4 }, issue: '' });
  } else if (['Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract'].includes(code)) {
    const delta = code === 'Equal' || code === 'NumpadAdd' ? 0.1 : -0.1;
    game.set({ hand: { ...hand, size: Math.min(3, Math.max(0.25, Number((hand.size + delta).toFixed(4)))) }, issue: '' });
  } else return false;
  return true;
}

export async function drop(source: Source) {
  const { hand, saving } = game.get();
  const { hit } = ghost;
  if (!hand || saving || hand !== ghost.hand || !hit || hit.reason || paused()) return;
  game.set({ saving: true, issue: '' });
  try {
    const { place } = hit;
    if (hand.id) await source.write('move_thing', { id: hand.id, place });
    else await source.write('create_thing', { kind: hand.kind, place });
    game.set({ hand: null });
    playEffect('set-down');
  } catch (e) {
    if (game.get().hand === hand) game.set({ issue: explain(e) });
  } finally {
    game.set({ saving: false });
  }
}

// A translucent footprint and a triangular front edge. They stay legible
// over the original and over an obstruction, including when both coincide.
export function Carry({ layout }: { layout: Layout }) {
  const hand = useGame((s) => s.hand);
  const root = useRef<Group>(null);
  const tint = useRef<MeshBasicMaterial>(null);
  const direction = useMemo(() => new Vector3(), []);
  useFrame(({ camera }) => {
    if (!hand || !root.current) return;
    const current = hand.id && (kinds[hand.kind]!.shape === 'words' || sheet(hand.kind))
      ? layout.placements.find(p => p.widget.id === hand.id)?.widget : undefined;
    const hit = !paused() ? aimPlace(layout, camera.position, camera.getWorldDirection(direction),
      current ? { ...hand, content: current.content } : hand) : null;
    if (game.get().issue && JSON.stringify(ghost.hit?.place) !== JSON.stringify(hit?.place)) game.set({ issue: '' });
    ghost.hit = hit;
    ghost.hand = hand;
    root.current.visible = !!hit;
    const outside = game.get().zone === layout.yard?.zone;
    game.set({ reason: hit?.reason ?? (outside ? 'Step onto the yard plot' : 'Aim into the room or hall') });
    if (!hit) return;
    const { pose, place, footprint } = hit;
    root.current.scale.set(hand.size * footprint[0], hand.size * footprint[1], 1);
    const floor = place.surface === 'floor';
    root.current.position.set(pose.x, floor ? 0.035 : place.y, pose.z);
    root.current.rotation.set(floor ? -Math.PI / 2 : 0, pose.rotY, 0, 'YXZ');
    tint.current!.color.set(hit.reason ? '#ff3030' : '#72ffe0');
  });
  if (!hand) return null;
  return (
    <group ref={root}>
      <mesh userData={{ aim: false }} renderOrder={20}>
        <planeGeometry />
        <meshBasicMaterial
          ref={tint}
          side={DoubleSide}
          transparent
          opacity={0.55}
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh userData={{ aim: false }} position={[0, -0.34, 0.01]} rotation={[0, 0, -Math.PI / 2]} renderOrder={21}>
        <circleGeometry args={[0.13, 3]} />
        <meshBasicMaterial color="#162524" transparent opacity={0.85} side={DoubleSide} depthTest={false} depthWrite={false} />
      </mesh>
    </group>
  );
}
