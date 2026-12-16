import { title } from '../../game/lettering';
import type { GaugeBody } from './fields';
import { Box, Face, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, FONT } from '../../game/textures';

/** A dial on a card, filled as far as the value. */
export default function Gauge({ p, style }: LookProps<GaugeBody>) {
  const widget = p.widget;
  const tex = useTexture(
    () =>
      drawnTexture(128, 128, `gauge:${widget.id}`, (ctx, _r, w, h) => {
        const max = widget.max ?? Math.max(widget.value, 1);
        const t = Math.max(0, Math.min(1, widget.value / max));
        ctx.fillStyle = '#efe6cf';
        ctx.fillRect(0, 0, w, h);
        const cx = w / 2;
        const cy = 70;
        const R = 46;
        // The scale: a half circle, filled as far as the value.
        ctx.lineWidth = 9;
        ctx.strokeStyle = '#cfc2a4';
        ctx.beginPath();
        ctx.arc(cx, cy, R, Math.PI, 2 * Math.PI);
        ctx.stroke();
        ctx.strokeStyle = '#b3402e';
        ctx.beginPath();
        ctx.arc(cx, cy, R, Math.PI, Math.PI * (1 + t));
        ctx.stroke();
        const a = Math.PI * (1 + t);
        ctx.strokeStyle = '#2b2118';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * (R - 8), cy + Math.sin(a) * (R - 8));
        ctx.stroke();
        ctx.fillStyle = '#2b2118';
        ctx.fillRect(cx - 4, cy - 4, 8, 8);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.font = `bold 22px ${FONT}`;
        ctx.fillText(widget.content ? String(widget.value) : '—', cx, 76, 58);
        if (widget.content) {
          ctx.font = 'bold 12px ' + FONT;
          ctx.fillText('0', 18, 74);
          ctx.fillText(String(max), 110, 74, 32);
          const label = widget.content.label !== widget.label ? widget.content.label : '';
          title(ctx, [label, widget.content.unit].filter(Boolean).join(' · '), 4, 1, 120, 17, 14);
        }
        ctx.font = `bold 12px ${FONT}`;
        title(ctx, widget.label, 8, 98, w - 16, 26, 12);
      }, 0.72),
    [widget.id, widget.content, widget.value, widget.max, widget.label],
  );
  return (
    <Interactable p={p} box={{ size: [0.95, 0.95, 0.3], at: [0, 0, 0.15] }}>
      <Box size={[0.84, 0.84, 0.05]} at={[0, 0, 0.025]} color={style.wood} />
      <Face size={[0.72, 0.72]} at={[0, 0, 0.055]} map={tex} glow={0.14} />
    </Interactable>
  );
}
