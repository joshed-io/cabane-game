import type { FrameBody } from './fields';
import { Box, Interactable, usePicture, type LookProps } from '../../game/parts';
import { shade } from '../../game/textures';

/** How far back the frame leans on its stand. */
const LEAN = 0.2;

/** A photo frame standing on the table, leaning back on its stand, fitted to the picture's shape. */
export default function Frame({ p, style, source }: LookProps<FrameBody>) {
  const widget = p.widget;
  const { pic, failed } = usePicture(source, widget.image, p.zone);
  const aspect = pic?.aspect ?? 4 / 3;
  // Fit the picture in 0.3 m by 0.26 m, whatever its shape.
  const w = Math.min(0.3, 0.26 * aspect);
  const h = w / aspect;
  const blank = failed ? '#6d5f55' : '#b9ae99';
  const wood = shade(style.wood, -0.06);
  return (
    <Interactable p={p} box={{ size: [0.42, 0.38, 0.4], at: [0, 0.17, 0] }}>
      <group position={[0, 0, 0.03]} rotation={[-LEAN, 0, 0]}>
        <Box size={[w + 0.05, h + 0.05, 0.02]} at={[0, (h + 0.05) / 2, 0]} color={wood} />
        <mesh position={[0, (h + 0.05) / 2, 0.0105]}>
          <planeGeometry args={[w, h]} />
          {pic ? <meshBasicMaterial map={pic.texture} color="#d9d4cc" /> : <meshLambertMaterial color={blank} />}
        </mesh>
      </group>
      {/* The stand behind it. */}
      <Box size={[0.03, (h + 0.05) * 0.8, 0.012]} at={[0, (h + 0.05) * 0.38, -0.05]} rot={[0.35, 0, 0]} color={wood} />
    </Interactable>
  );
}
