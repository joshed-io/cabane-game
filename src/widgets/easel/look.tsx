import { Box, Face, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, grain, shade, fitText } from '../../game/textures';

/** Words on a canvas. */
export default function Easel({ p, style }: LookProps) {
  const tex = useTexture(
    () =>
      drawnTexture(96, 72, `easel:${p.widget.id}`, (ctx, r, w, h) => {
        ctx.fillStyle = '#f4f1e8';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#3d4a5c';
        ctx.fillRect(0, 0, w, 9);
        const fit = fitText(ctx, p.widget.content?.text ?? '', 84, 51, [14, 12, 10, 8], (px) => px + 'px Georgia');
        ctx.font = fit.px + 'px Georgia';
        ctx.textAlign = 'center';
        fit.lines.forEach((line, i) => ctx.fillText(line, 48, 38 + (i - (fit.lines.length - 1) / 2) * fit.lh));
        grain(ctx, r, w, h, 0.015);
      }),
    [p.widget.id, p.widget.content?.text],
  );
  return (
    <Interactable p={p} box={{ size: [1.0, 1.9, 0.8], at: [0, 0.95, 0] }}>
      <Box size={[0.05, 1.7, 0.05]} at={[-0.32, 0.84, 0.05]} color={style.wood} rot={[0.12, 0, 0.12]} />
      <Box size={[0.05, 1.7, 0.05]} at={[0.32, 0.84, 0.05]} color={style.wood} rot={[0.12, 0, -0.12]} />
      <Box size={[0.05, 1.7, 0.05]} at={[0, 0.84, -0.22]} color={style.wood} rot={[-0.2, 0, 0]} />
      <Box size={[0.8, 0.04, 0.08]} at={[0, 0.92, 0.12]} color={shade(style.wood, 0.08)} />
      <group position={[0, 1.27, 0.1]} rotation={[-0.12, 0, 0]}>
        <Box size={[0.9, 0.68, 0.03]} at={[0, 0, 0]} color="#d8d0bd" />
        <Face size={[0.86, 0.64]} at={[0, 0, 0.017]} map={tex} glow={0.2} />
      </group>
    </Interactable>
  );
}
