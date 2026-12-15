import { Box, Face, Interactable, useCard, type LookProps } from '../../game/parts';
import { shade } from '../../game/textures';

/** A plinth with a question on it. */
export default function Quiz({ p, style }: LookProps) {
  const tex = useCard(p.widget, p.widget.content?.prompt?.trim() || 'No question yet', true);
  return (
    <Interactable p={p} box={{ size: [0.9, 1.9, 0.9], at: [0, 0.95, 0] }}>
      <Box size={[0.56, 0.1, 0.56]} at={[0, 0.05, 0]} color={shade(style.wood, -0.04)} />
      <Box size={[0.44, 0.36, 0.44]} at={[0, 0.28, 0]} color={style.wood} />
      <Box size={[0.56, 0.06, 0.56]} at={[0, 0.49, 0]} color={shade(style.wood, 0.08)} />
      <Box size={[0.78, 0.5, 0.06]} at={[0, 0.77, 0]} color="#1d3346" />
      <Face size={[0.74, 0.46]} at={[0, 0.77, 0.032]} map={tex} glow={0.25} />
      <Face size={[0.74, 0.46]} at={[0, 0.77, -0.032]} rot={[0, Math.PI, 0]} map={tex} glow={0.25} />
    </Interactable>
  );
}
