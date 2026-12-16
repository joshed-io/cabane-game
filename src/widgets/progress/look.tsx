import { title } from '../../game/lettering';
import { ofGoal, share, type ProgressBody } from './fields';
import { Box, Face, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, FONT, grain, shade } from '../../game/textures';

/** A board with what it measures, the numbers written out, and a long bar filled as far as the value. */
export default function Progress({ p, style }: LookProps<ProgressBody>) {
  const widget = p.widget;
  const wide = p.span === 2;
  // One face writes what it measures over the numbers; two faces, side by side.
  const [PW, PH] = wide ? [300, 64] : [140, 78];
  const bar = widget.colour ?? '#4f8a55';
  const tex = useTexture(
    () =>
      drawnTexture(PW, PH, `progress:${widget.id}`, (ctx, r, w, h) => {
        const t = share(widget);
        const done = t >= 1;
        ctx.fillStyle = '#f1ead6';
        ctx.fillRect(0, 0, w, h);
        const m = 8;
        const barH = wide ? 22 : 18;
        const barY = h - m - barH;
        const numbers = !widget.content ? 'No reading' : done ? `${ofGoal(widget)} ✓` : ofGoal(widget);
        ctx.fillStyle = '#2b2118';
        title(ctx, widget.label, m, 3, wide ? w * 0.55 : w - 2 * m, 24, 16);
        ctx.fillStyle = done ? '#3f7d4d' : '#8a3a2c';
        ctx.font = 'bold 16px ' + FONT;
        ctx.textAlign = wide ? 'right' : 'center';
        ctx.fillText(numbers, wide ? w - m : w / 2, barY - 5, wide ? w * 0.38 : w - 2 * m);
        // The bar: a groove, filled as far as the value, with a tick every tenth.
        ctx.fillStyle = '#d8cdb2';
        ctx.fillRect(m, barY, w - 2 * m, barH);
        ctx.fillStyle = bar;
        ctx.fillRect(m, barY, (w - 2 * m) * Math.min(1, t), barH);
        ctx.fillStyle = 'rgba(43,33,24,0.25)';
        for (let k = 1; k < 10; k++) ctx.fillRect(Math.round(m + ((w - 2 * m) * k) / 10), barY + barH - 4, 1, 4);
        ctx.strokeStyle = '#5b4e3f';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(m, barY, w - 2 * m, barH);
        // The share, written in the bar where there's room.
        const pct = !widget.content ? '' : `${Math.round(t * 100)}%`;
        ctx.font = `bold ${barH - 7}px ${FONT}`;
        ctx.textBaseline = 'middle';
        const fillW = (w - 2 * m) * Math.min(1, t);
        const pw = ctx.measureText(pct).width;
        if (fillW > pw + 8) {
          ctx.textAlign = 'right';
          ctx.fillStyle = '#f6ecd4';
          ctx.fillText(pct, m + fillW - 4, barY + barH / 2 + 0.5);
        } else {
          ctx.textAlign = 'left';
          ctx.fillStyle = '#5b4e3f';
          ctx.fillText(pct, m + fillW + 4, barY + barH / 2 + 0.5);
        }
        grain(ctx, r, w, h, 0.015);
      }, PW / 100),
    [widget.id, widget.content, widget.label, widget.value, widget.goal, widget.unit, bar, PW, PH],
  );
  const W = PW / 100;
  const H = PH / 100;
  return (
    <Interactable p={p} box={{ size: [W + 0.25, H + 0.3, 0.3], at: [0, 0, 0.15] }}>
      <Box size={[W + 0.1, H + 0.1, 0.05]} at={[0, 0, 0.025]} color={shade(style.wood, -0.04)} />
      <Face size={[W, H]} at={[0, 0, 0.055]} map={tex} glow={0.14} />
    </Interactable>
  );
}
