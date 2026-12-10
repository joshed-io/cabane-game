import { useMemo } from 'react';
import { pickOf, type ChoiceBody } from './fields';
import { Box, Face, HAND, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, FONT, fitText } from '../../game/textures';
import { mergeRows, useVisitRows } from '../../ui/kit';

/** A card on the wall: the question, and a box per answer, the one picked ticked. */
export default function Choice({ p, style, source }: LookProps<ChoiceBody>) {
  const widget = p.widget;
  const mine = useVisitRows(widget, source);
  const picked = useMemo(() => pickOf(widget, mergeRows(widget.rows ?? [], mine))?.option ?? null, [widget, mine]);
  const tex = useTexture(
    () =>
      drawnTexture(140, 120, `choice:${widget.id}:${picked ?? ''}`, (ctx, _r, w) => {
        ctx.fillStyle = '#f3ecda';
        ctx.fillRect(0, 0, w, 120);
        ctx.fillStyle = '#2b2118';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const q = fitText(ctx, widget.question, w - 20, 34, [13, 11, 10, 9, 8], (px) => `bold ${px}px ${FONT}`);
        ctx.font = `bold ${q.px}px ${FONT}`;
        q.lines.forEach((line, i) => ctx.fillText(line, w / 2, 22 + (i - (q.lines.length - 1) / 2) * q.lh));
        const n = widget.options.length;
        const gap = Math.min(15, 72 / n);
        ctx.textAlign = 'left';
        ctx.font = `${Math.min(9, gap - 4)}px ${HAND}`;
        widget.options.forEach((o, i) => {
          const y = 48 + i * gap;
          const on = o === picked;
          ctx.strokeStyle = '#5a4a36';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(19, y, 4, 0, Math.PI * 2);
          ctx.stroke();
          if (on) {
            ctx.fillStyle = '#2f7a43';
            ctx.beginPath();
            ctx.arc(19, y, 2.6, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = picked && !on ? 'rgba(43,33,24,0.4)' : '#2b2118';
          ctx.fillText(o, 29, y + 0.5, w - 38);
        });
      }),
    [widget.id, widget.question, widget.options, picked],
  );
  return (
    <Interactable p={p} box={{ size: [1.1, 1.0, 0.3], at: [0, 0, 0.15] }}>
      <Box size={[1.0, 0.86, 0.04]} at={[0, 0, 0.02]} color={style.trim} />
      <Face size={[0.92, 0.79]} at={[0, 0, 0.042]} map={tex} glow={0.1} />
    </Interactable>
  );
}
