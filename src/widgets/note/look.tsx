import { letter } from '../../game/lettering';
import type { NoteBody } from './fields';
import { Box, Face, HAND, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, FONT, grain, wrapText } from '../../game/textures';

/** A sheet of paper on the wall: its title, and the start of what it says. */
export default function Note({ p, style }: LookProps<NoteBody>) {
  const written = p.widget.text ?? '';
  const [, height] = p.footprint ?? [1.4, 1];
  const H = height === 1 ? 0.67 : height - 0.1;
  const W = H * 0.75;
  const pw = height === 1 ? 96 : Math.round(W * 112);
  const ph = height === 1 ? 128 : Math.round(H * 112);
  const tex = useTexture(
    () =>
      drawnTexture(pw, ph, `note:${p.widget.id}`, (ctx, r, w, h) => {
        ctx.fillStyle = '#efe6cf';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#3a2f25';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.font = `bold 13px ${FONT}`;
        const lines = wrapText(ctx, p.widget.label, w - 14, 2);
        lines.forEach((l, i) => ctx.fillText(l, w / 2, 9 + i * 14));
        const top = 14 + lines.length * 15;
        if (written) {
          letter(ctx, written, HAND, 8, top, w - 16, h - top - 8, height === 1 ? 11 : 14, 8, true);
        } else {
          // An empty note shows ruled lines.
          ctx.fillStyle = '#8b7d6a';
          for (let y = top + 2; y < h - 12; y += 7) ctx.fillRect(10, y, 20 + Math.floor(r() * (w - 34)), 2);
        }
        grain(ctx, r, w, h, 0.02);
      }),
    [p.widget.id, p.widget.label, written, pw, ph],
  );
  return (
    <Interactable p={p} box={{ size: [W + 0.08, H + 0.08, 0.3], at: [0, 0, 0.15] }}>
      <Box size={[W + 0.08, H + 0.08, 0.03]} at={[0, 0, 0.015]} color={style.wood} />
      <Face size={[W, H]} at={[0, 0, 0.034]} map={tex} glow={0.12} />
      <Box size={[0.05, 0.05, 0.03]} at={[0, H / 2 - 0.03, 0.05]} color="#b3402e" />
    </Interactable>
  );
}
