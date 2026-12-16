import { title } from '../../game/lettering';
import { faceTier } from '../../../shared/space.mjs';
import { letter } from '../../game/lettering';
import { Box, Face, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, grain, shade } from '../../game/textures';

/** Words on a canvas. */
export default function Easel({ p, style }: LookProps) {
  const height = 72 + faceTier(p.widget.content?.text) * 12;
  const H = height / 112;
  const tex = useTexture(
    () =>
      drawnTexture(96, height, `easel:${p.widget.id}`, (ctx, r, w, h) => {
        ctx.fillStyle = '#f4f1e8';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#3d4a5c';
        ctx.fillRect(0, 0, w, 9);
        title(ctx, p.widget.label, 5, 11, w - 10, 23, 12);
        letter(ctx, p.widget.content?.text ?? '', 'Georgia', 6, 36, 84, h - 40, 14, 7);
        grain(ctx, r, w, h, 0.015);
      }, 0.86),
    [p.widget.id, p.widget.label, p.widget.content?.text],
  );
  return (
    <Interactable p={p} box={{ size: [1.0, 2, 0.8], at: [0, 0.95, 0] }}>
      <Box size={[0.05, 1.7, 0.05]} at={[-0.32, 0.84, -0.02]} color={style.wood} rot={[-0.12, 0, 0.12]} />
      <Box size={[0.05, 1.7, 0.05]} at={[0.32, 0.84, -0.02]} color={style.wood} rot={[-0.12, 0, -0.12]} />
      <Box size={[0.05, 1.7, 0.05]} at={[0, 0.84, -0.22]} color={style.wood} rot={[-0.2, 0, 0]} />
      <Box size={[0.8, 0.04, 0.25]} at={[0, 0.92, 0.07]} color={shade(style.wood, 0.08)} />
      <group position={[0, 0.95 + H / 2, 0.1]} rotation={[-0.12, 0, 0]}>
        <Box size={[0.9, H + 0.04, 0.03]} at={[0, 0, 0]} color="#d8d0bd" />
        <Face size={[0.86, H]} at={[0, 0, 0.017]} map={tex} glow={0.2} />
      </group>
    </Interactable>
  );
}
