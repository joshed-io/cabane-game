import { Box, Face, Interactable, glyphTexture, useTexture, type LookProps } from '../../game/parts';
import { shade } from '../../game/textures';

/** A lectern with a deck of cards on it. */
export default function Flashcards({ p, style }: LookProps) {
  const tex = useTexture(() => glyphTexture(`cards:${p.widget.id}`, 'Aa', '#efe6cf', '#2b2118'), [p.widget.id]);
  return (
    <Interactable p={p} box={{ size: [0.9, 1.9, 0.9], at: [0, 0.95, 0] }}>
      <Box size={[0.5, 0.06, 0.5]} at={[0, 0.03, 0]} color={style.wood} />
      <Box size={[0.12, 1.0, 0.12]} at={[0, 0.55, 0]} color={style.wood} />
      <group position={[0, 1.1, 0.02]} rotation={[-0.5, 0, 0]}>
        <Box size={[0.66, 0.05, 0.5]} at={[0, 0, 0]} color={shade(style.wood, 0.1)} />
        <Box size={[0.3, 0.06, 0.22]} at={[0, 0.055, 0]} color="#d9cfb6" />
        <Face size={[0.3, 0.22]} at={[0, 0.087, 0]} rot={[-Math.PI / 2, 0, 0]} map={tex} glow={0.25} />
      </group>
    </Interactable>
  );
}
