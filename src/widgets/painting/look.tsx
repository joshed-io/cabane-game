import type { PaintingBody } from './fields';
import { Box, Interactable, usePicture, type LookProps } from '../../game/parts';
import { shade } from '../../game/textures';

/** One framed picture, fitted to its share of the wall whatever its shape. */
export default function Painting({ p, style, source }: LookProps<PaintingBody>) {
  const widget = p.widget;
  const { pic, failed } = usePicture(source, widget.image, p.zone);
  // Fit the canvas in its share of the wall, whatever the picture's shape: one face, or two for a large one.
  const [maxW, maxH] = p.span === 2 ? [2.9, 1.9] : [1.3, 1.15];
  const aspect = pic?.aspect ?? 4 / 3;
  const w = Math.min(maxW, maxH * aspect);
  const h = w / aspect;
  const blank = failed ? '#6d5f55' : '#b9ae99';
  return (
    <Interactable p={p} box={{ size: [w + 0.3, h + 0.3, 0.3], at: [0, 0, 0.15] }}>
      <Box size={[w + 0.14, h + 0.14, 0.05]} at={[0, 0, 0.025]} color={shade(style.wood, -0.04)} />
      <Box size={[w + 0.06, h + 0.06, 0.02]} at={[0, 0, 0.052]} color="#b8944a" />
      <mesh position={[0, 0, 0.066]}>
        <planeGeometry args={[w, h]} />
        {pic ? <meshBasicMaterial map={pic.texture} color="#d9d4cc" /> : <meshLambertMaterial color={blank} />}
      </mesh>
    </Interactable>
  );
}
