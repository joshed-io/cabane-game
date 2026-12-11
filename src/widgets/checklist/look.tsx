import { useMemo } from 'react';
import { tickedIds, type ChecklistBody } from './fields';
import { Box, Face, HAND, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, FONT, shade, wrapText } from '../../game/textures';
import { mergeRows, useVisitRows } from '../../ui/kit';

/** A clipboard on the wall: a sheet with a box per item, ticked as the results file says. */
export default function Checklist({ p, style, source }: LookProps<ChecklistBody>) {
  const widget = p.widget;
  const mine = useVisitRows(widget, source);
  const ticked = useMemo(() => tickedIds(widget, mergeRows(widget.rows ?? [], mine)), [widget, mine]);
  const key = widget.items.map((i) => (ticked.has(i.id) ? '1' : '0')).join('');
  const tex = useTexture(
    () =>
      drawnTexture(120, 160, `checklist:${widget.id}:${key}`, (ctx, _r, w, h) => {
        ctx.fillStyle = '#f6f2e6';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#2b2118';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `bold 11px ${FONT}`;
        ctx.fillText(wrapText(ctx, widget.title ?? widget.label, w - 20, 1)[0] ?? '', w / 2, 24);
        ctx.fillRect(14, 33, w - 28, 0.8);
        const ROWS = 8;
        const over = widget.items.length - ROWS;
        ctx.textAlign = 'left';
        ctx.font = `8px ${HAND}`;
        widget.items.slice(0, over > 0 ? ROWS - 1 : ROWS).forEach((item, i) => {
          const y = 45 + i * 13;
          const on = ticked.has(item.id);
          ctx.strokeStyle = '#5a4a36';
          ctx.lineWidth = 1;
          ctx.strokeRect(12.5, y - 4.5, 9, 9);
          if (on) {
            ctx.strokeStyle = '#2f7a43';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(13.5, y);
            ctx.lineTo(16.5, y + 3.5);
            ctx.lineTo(23, y - 5);
            ctx.stroke();
          }
          const text = wrapText(ctx, item.text, w - 40, 1)[0] ?? '';
          ctx.fillStyle = on ? 'rgba(43,33,24,0.45)' : '#2b2118';
          ctx.fillText(text, 27, y + 0.5);
        });
        if (!widget.items.length) {
          ctx.fillStyle = '#7d705e';
          ctx.fillText('Nothing to tick', 14, 45.5);
        }
        if (over > 0) {
          ctx.fillStyle = '#7d705e';
          ctx.fillText(`+ ${over + 1} more`, 27, 45 + (ROWS - 1) * 13 + 0.5);
        }
        ctx.fillStyle = '#7d705e';
        ctx.textAlign = 'right';
        ctx.fillText(`${ticked.size} / ${widget.items.length}`, w - 12, h - 10);
      }),
    [widget.id, widget.title, widget.label, widget.items, key],
  );
  return (
    <Interactable p={p} box={{ size: [1.0, 1.3, 0.3], at: [0, 0, 0.15] }}>
      <Box size={[0.86, 1.14, 0.03]} at={[0, 0, 0.015]} color={shade(style.wood, -0.05)} />
      <Face size={[0.76, 1.01]} at={[0, -0.04, 0.032]} map={tex} glow={0.1} />
      <Box size={[0.3, 0.08, 0.04]} at={[0, 0.52, 0.045]} color="#9a9aa0" />
      <Box size={[0.12, 0.05, 0.05]} at={[0, 0.555, 0.07]} color="#7c7c84" />
    </Interactable>
  );
}
