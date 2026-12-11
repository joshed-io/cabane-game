import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import { heardThisVisit, type AnswerphoneBody } from './fields';
import { Box, Face, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, FONT, grain } from '../../game/textures';
import { shown } from '../../game/rooms';
import { useVisitRows } from '../../ui/kit';

/** The light: red and bright above white in Smooth, so it blooms. */
const LIT: [number, number, number] = [3, 0.5, 0.35];

/** A light that blinks about once a second while something is new. */
function Light({ on, glow }: { on: boolean; glow?: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    // Only while its room is drawn: hidden, the blink is nobody's.
    if (ref.current?.parent && shown(ref.current.parent)) ref.current.visible = on && clock.elapsedTime % 1.1 < 0.6;
  });
  return (
    <>
      <Box size={[0.035, 0.012, 0.035]} at={[0.14, 0.098, 0.07]} color={on ? '#4a1612' : '#2b1a18'} />
      <mesh ref={ref} position={[0.14, 0.106, 0.07]}>
        <boxGeometry args={[0.03, 0.008, 0.03]} />
        {glow ? <meshBasicMaterial color={LIT} toneMapped={false} /> : <meshBasicMaterial color="#ff5a3c" />}
      </mesh>
    </>
  );
}

/** A small answering machine: a cassette window, a count on its display, and a light that blinks when something is new. */
export default function Answerphone({ p, glow, source }: LookProps<AnswerphoneBody>) {
  const widget = p.widget;
  // What was played in this visit counts at once, not when the cabin next loads.
  const mine = useVisitRows(widget, source);
  const n = heardThisVisit(widget, mine).count;
  const display = useTexture(
    () =>
      drawnTexture(48, 24, `answerphone:${widget.id}:${n}`, (ctx, r, w, h) => {
        ctx.fillStyle = '#10140f';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = n ? '#ff7a52' : '#5e6b52';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `bold 18px ${FONT}`;
        ctx.fillText(n > 99 ? '99' : String(n), w / 2, h / 2 + 1);
        grain(ctx, r, w, h, 0.03);
      }),
    [widget.id, n],
  );
  const tape = useTexture(
    () =>
      drawnTexture(64, 32, 'answerphone:tape', (ctx, r, w, h) => {
        ctx.fillStyle = '#1b1b1d';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#c9c1ae';
        ctx.fillRect(6, 6, w - 12, h - 12);
        ctx.fillStyle = '#2a2a2a';
        for (const x of [20, 44]) {
          ctx.beginPath();
          ctx.arc(x, h / 2, 6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#6b5e4b';
        ctx.fillRect(26, h / 2 - 2, 12, 4);
        grain(ctx, r, w, h, 0.03);
      }),
    [],
  );
  return (
    <Interactable p={p} box={{ size: [0.44, 0.3, 0.5], at: [0, 0.12, 0] }}>
      {/* The body, its top sloping a little towards the player. */}
      <Box size={[0.36, 0.08, 0.26]} at={[0, 0.04, 0]} color="#2c2c30" />
      <group position={[0, 0.08, 0]} rotation={[0.12, 0, 0]}>
        <Box size={[0.34, 0.012, 0.24]} at={[0, 0.006, 0]} color="#38383d" />
        <Face size={[0.15, 0.075]} at={[-0.07, 0.0125, -0.03]} rot={[-Math.PI / 2, 0, 0]} map={tape} glow={0.05} />
        <Face size={[0.07, 0.035]} at={[0.11, 0.0125, -0.05]} rot={[-Math.PI / 2, 0, 0]} map={display} glow={n ? 0.6 : 0.2} />
        {/* Three keys along the front. */}
        {[-0.1, -0.04, 0.02].map((x) => (
          <Box key={x} size={[0.045, 0.014, 0.03]} at={[x, 0.016, 0.075]} color="#55555c" />
        ))}
      </group>
      <Light on={n > 0} glow={glow} />
      {/* The handset, lying along the back. */}
      <Box size={[0.32, 0.04, 0.06]} at={[0, 0.1, -0.1]} color="#232327" />
    </Interactable>
  );
}
