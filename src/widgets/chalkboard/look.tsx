import type { ChalkboardBody } from './fields';
import { Box, Face, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, FONT, grain, shade, wrapText } from '../../game/textures';

/** A slate with chalk on it: the conversation's name, and lines standing for its messages. */
export default function Chalkboard({ p, style }: LookProps<ChalkboardBody>) {
  const tex = useTexture(
    () =>
      drawnTexture(192, 116, `chalk:${p.widget.id}`, (ctx, r, w, h) => {
        ctx.fillStyle = '#243b30';
        ctx.fillRect(0, 0, w, h);
        // Old chalk, wiped but not washed.
        for (let k = 0; k < 16; k++) {
          ctx.fillStyle = `rgba(230,236,226,${0.03 + r() * 0.04})`;
          ctx.fillRect(Math.floor(r() * w), Math.floor(r() * h), 20 + Math.floor(r() * 50), 2 + Math.floor(r() * 5));
        }
        ctx.fillStyle = '#eef2e6';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.font = `bold 17px ${FONT}`;
        ctx.fillText(wrapText(ctx, p.widget.label, w - 16, 1)[0] ?? '', w / 2, 9);
        ctx.fillRect(w / 2 - 34, 30, 68, 2);
        ctx.fillStyle = 'rgba(238,242,230,0.75)';
        for (let y = 44; y < h - 14; y += 12) {
          let x = 14 + Math.floor(r() * 8);
          const end = w - 18 - Math.floor(r() * 60);
          while (x < end) {
            const len = 6 + Math.floor(r() * 16);
            ctx.fillRect(x, y + Math.floor(r() * 2), len, 2);
            x += len + 4;
          }
        }
        grain(ctx, r, w, h, 0.02);
      }),
    [p.widget.id, p.widget.label],
  );
  return (
    <Interactable p={p} box={{ size: [1.9, 1.3, 0.3], at: [0, 0, 0.15] }}>
      <Box size={[1.8, 1.16, 0.05]} at={[0, 0, 0.025]} color={style.wood} />
      <Face size={[1.66, 1.02]} at={[0, 0, 0.055]} map={tex} glow={0.1} />
      <Box size={[1.5, 0.04, 0.1]} at={[0, -0.6, 0.07]} color={shade(style.wood, 0.06)} />
      <Box size={[0.12, 0.03, 0.03]} at={[0.4, -0.57, 0.08]} color="#f1f1ea" />
    </Interactable>
  );
}
