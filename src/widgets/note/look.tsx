import type { NoteBody } from './fields';
import { Box, Face, HAND, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, fitText, FONT, grain, plainText, wrapText } from '../../game/textures';

/** A sheet of paper on the wall: its title, and the start of what it says. */
export default function Note({ p, style }: LookProps<NoteBody>) {
  const written = p.widget.text ? plainText(p.widget.text) : '';
  const tex = useTexture(
    () =>
      drawnTexture(96, 128, `note:${p.widget.id}`, (ctx, r, w, h) => {
        ctx.fillStyle = '#efe6cf';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#3a2f25';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.font = `bold 13px ${FONT}`;
        const lines = wrapText(ctx, p.widget.label, w - 14, 2);
        lines.forEach((l, i) => ctx.fillText(l, w / 2, 9 + i * 14));
        const top = 14 + lines.length * 15;
        if (written && written !== '-') {
          // What the note says, as far as the paper goes. The panel has all of it.
          ctx.textAlign = 'left';
          const body = fitText(ctx, written, w - 16, h - top - 8, [8, 7, 6], (px) => `${px}px ${HAND}`, 1.25);
          ctx.fillStyle = '#3a2f25';
          body.lines.forEach((l, i) => ctx.fillText(l, 8, top + i * body.lh));
        } else {
          // A note kept in a file isn't read until it's opened: lines stand in for its words.
          ctx.fillStyle = '#8b7d6a';
          for (let y = top + 2; y < h - 12; y += 7) ctx.fillRect(10, y, 20 + Math.floor(r() * (w - 34)), 2);
        }
        grain(ctx, r, w, h, 0.02);
      }),
    [p.widget.id, p.widget.label, written],
  );
  return (
    <Interactable p={p} box={{ size: [0.9, 1.1, 0.3], at: [0, 0, 0.15] }}>
      <Box size={[0.74, 0.96, 0.03]} at={[0, 0, 0.015]} color={style.wood} />
      <Face size={[0.64, 0.86]} at={[0, 0, 0.034]} map={tex} glow={0.12} />
      <Box size={[0.05, 0.05, 0.03]} at={[0, 0.39, 0.05]} color="#b3402e" />
    </Interactable>
  );
}
