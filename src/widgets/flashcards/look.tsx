import { Box, Face, Interactable, useCard, type LookProps } from '../../game/parts';
import { shade } from '../../game/textures';

/** A lectern with a deck of cards on it. */
export default function Flashcards({ p, style }: LookProps) {
  const n = p.widget.content?.cards?.length ?? 0;
  const tex = useCard(p.widget, n + (n === 1 ? ' card' : ' cards'));
  return (
    <Interactable p={p} box={{ size: [0.9, 1.9, 0.9], at: [0, 0.95, 0] }}>
      <Box size={[0.5, 0.06, 0.5]} at={[0, 0.03, 0]} color={style.wood} />
      <Box size={[0.12, 0.39, 0.12]} at={[0, 0.25, 0]} color={style.wood} />
      <group position={[0, 0.47, 0.02]} rotation={[0.96, 0, 0]}>
        <Box size={[0.66, 0.05, 0.5]} at={[0, 0, 0]} color={shade(style.wood, 0.1)} />
        <Box size={[0.58, 0.06, 0.38]} at={[0, 0.055, 0]} color="#d9cfb6" />
        <Face size={[0.58, 0.38]} at={[0, 0.087, 0]} rot={[-Math.PI / 2, 0, 0]} map={tex} glow={0.25} />
      </group>
    </Interactable>
  );
}
