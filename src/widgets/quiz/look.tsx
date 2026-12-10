import { Box, Face, Interactable, glyphTexture, useTexture, type LookProps } from '../../game/parts';
import { shade } from '../../game/textures';

/** A plinth with a question on it. */
export default function Quiz({ p, style }: LookProps) {
  const tex = useTexture(() => glyphTexture(`quiz:${p.widget.id}`, '?', '#28445c', '#f1e3c4'), [p.widget.id]);
  return (
    <Interactable p={p} box={{ size: [0.9, 1.9, 0.9], at: [0, 0.95, 0] }}>
      <Box size={[0.56, 0.1, 0.56]} at={[0, 0.05, 0]} color={shade(style.wood, -0.04)} />
      <Box size={[0.44, 0.8, 0.44]} at={[0, 0.5, 0]} color={style.wood} />
      <Box size={[0.56, 0.06, 0.56]} at={[0, 0.93, 0]} color={shade(style.wood, 0.08)} />
      <Box size={[0.5, 0.5, 0.06]} at={[0, 1.24, 0]} color="#1d3346" />
      <Face size={[0.46, 0.46]} at={[0, 1.24, 0.032]} map={tex} glow={0.25} />
      <Face size={[0.46, 0.46]} at={[0, 1.24, -0.032]} rot={[0, Math.PI, 0]} map={tex} glow={0.25} />
    </Interactable>
  );
}
