import type { ListBody } from './fields';
import { Box, Face, HAND, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, FONT, grain, wrapText } from '../../game/textures';

/** A sheet on a cork backing, a line per item. */
export default function List({ p, style }: LookProps<ListBody>) {
  const widget = p.widget;
  const tex = useTexture(
    () =>
      drawnTexture(160, 120, `list:${widget.id}`, (ctx, r, w, h) => {
        ctx.fillStyle = '#b98b57';
        ctx.fillRect(0, 0, w, h);
        grain(ctx, r, w, h, 0.07);
        ctx.fillStyle = '#efe6cf';
        ctx.fillRect(w / 2 - 50, 6, 100, 18);
        ctx.fillStyle = '#2b2118';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `bold 12px ${FONT}`;
        ctx.fillText(wrapText(ctx, widget.label, 94, 1)[0] ?? '', w / 2, 16);
        // A sheet with a line per item, ticked and struck through when it's done. The last line counts what's left over.
        ctx.fillStyle = '#f4f0e2';
        ctx.fillRect(10, 29, w - 20, h - 36);
        const ROWS = 6;
        const over = widget.items.length - ROWS;
        ctx.textAlign = 'left';
        ctx.font = `8px ${HAND}`;
        widget.items.slice(0, over > 0 ? ROWS - 1 : ROWS).forEach((item, i) => {
          const y = 40 + i * 13;
          const done = typeof item !== 'string' && item.done === true;
          const text = wrapText(ctx, typeof item === 'string' ? item : item.text, w - 48, 1)[0] ?? '';
          ctx.strokeStyle = '#5a4a36';
          ctx.lineWidth = 1;
          ctx.strokeRect(16.5, y - 3.5, 7, 7);
          if (done) {
            ctx.fillStyle = '#3f7d4d';
            ctx.fillRect(18, y - 2, 4, 4);
          }
          ctx.fillStyle = done ? 'rgba(43,33,24,0.45)' : '#2b2118';
          ctx.fillText(text, 29, y + 0.5);
          if (done) ctx.fillRect(29, y, ctx.measureText(text).width, 0.8);
        });
        if (over > 0) {
          ctx.fillStyle = '#7d705e';
          ctx.fillText(`+ ${over + 1} more`, 29, 40 + (ROWS - 1) * 13 + 0.5);
        }
      }),
    [widget.id, widget.label, widget.items],
  );
  return (
    <Interactable p={p} box={{ size: [1.4, 1.1, 0.3], at: [0, 0, 0.15] }}>
      <Box size={[1.3, 1.0, 0.05]} at={[0, 0, 0.025]} color={style.wood} />
      <Face size={[1.2, 0.9]} at={[0, 0, 0.055]} map={tex} glow={0.08} />
    </Interactable>
  );
}
