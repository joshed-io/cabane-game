import type { ComponentType } from 'react';
import { CRATE, folderOf } from '../widgets/registry';
import { useVisitRows } from '../ui/kit';
import { attentionOf, specOf } from '../world/schema';
import type { Style } from '../world/style';
import { Box, Face, Marker, useTexture, type LookProps } from './parts';
import { textTexture } from './textures';

// What each widget looks like is in its own folder, src/widgets/<type>/look.tsx,
// found here by itself. This file draws whichever one a placement names, and
// over it what every widget can have: the marker for something that needs attention.

const looks = import.meta.glob<{ default: ComponentType<LookProps<any>> }>('../widgets/*/look.tsx', { eager: true });
const LOOK = new Map(Object.entries(looks).map(([key, mod]) => [folderOf(key), mod.default]));

/** The colour of the marker over anything that needs attention, and of a lit lantern's glow. */
export const ATTENTION = '#ff8a5c';

export function WidgetView(props: LookProps) {
  const { p } = props;
  const View = LOOK.get(p.widget.type) ?? LOOK.get(CRATE)!;
  const flagged = attentionOf(p.widget, useVisitRows(p.widget, props.source)) !== null;
  return (
    <>
      <View {...props} />
      {flagged && (
        <group position={[p.x, p.y, p.z]} rotation={[0, p.rotY, 0]}>
          <Marker y={specOf(p.widget.type).top(p.span) + 0.24} color={ATTENTION} />
        </group>
      )}
    </>
  );
}

/** A room's name above its door, and a lantern beside it that's lit when something in the room needs attention. */
export function DoorSign({ name, pose, style, lit, glow = false }: { name: string; pose: { x: number; y: number; z: number; rotY: number }; style: Style; lit: boolean; glow?: boolean }) {
  const tex = useTexture(() => textTexture(name.toUpperCase(), { w: 256, h: 56, bg: '#241a12', fg: '#f1dfb6', size: 30, border: style.accent }), [name, style.accent]);
  return (
    <group position={[pose.x, 0, pose.z]} rotation={[0, pose.rotY, 0]}>
      <Box size={[1.7, 0.42, 0.05]} at={[0, pose.y, 0.02]} color={style.wood} />
      <Face size={[1.6, 0.35]} at={[0, pose.y, 0.05]} map={tex} glow={0.3} />
      <Box size={[0.04, 0.04, 0.2]} at={[1.2, 2.0, 0.1]} color="#1c1612" />
      <mesh position={[1.2, 1.86, 0.2]}>
        <boxGeometry args={[0.16, 0.22, 0.16]} />
        {lit && glow ? <meshBasicMaterial color={[2.0, 1.35, 0.3]} toneMapped={false} /> : <meshBasicMaterial color={lit ? '#ffd24a' : '#3d3329'} />}
      </mesh>
    </group>
  );
}
