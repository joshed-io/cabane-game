import { ofGoal, share, type ProgressBody } from './fields';
import { Box, Face, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, FONT, grain, shade, wrapText } from '../../game/textures';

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
        // The label on the left, the numbers on the right, both as large as fit the line above the bar.
        const numbers = done ? `${ofGoal(widget)} ✓` : ofGoal(widget);
        const lineH = barY - m - 3;
        const font = (px: number) => `bold ${px}px ${FONT}`;
        const sizes = [20, 18, 16, 14, 13, 12, 11, 10, 9, 8];
        // One line each: the largest size at which it fits the width, else the smallest, cut.
        const oneLine = (text: string, maxW: number, from: number[]) => {
          const px = from.find((s) => s <= lineH && (ctx.font = font(s), ctx.measureText(text).width <= maxW)) ?? from[from.length - 1]!;
          ctx.font = font(px);
          return { px, lines: wrapText(ctx, text, maxW, 1) };
        };
        ctx.textBaseline = 'alphabetic';
        if (wide) {
          const right = oneLine(numbers, (w - 2 * m) * 0.55, sizes);
          const rw = ctx.measureText(right.lines[0] ?? numbers).width;
          const left = oneLine(widget.label, w - 2 * m - rw - 8, sizes.filter((s) => s <= right.px + 2));
          ctx.textAlign = 'left';
          ctx.fillStyle = '#2b2118';
          ctx.font = font(left.px);
          ctx.fillText(left.lines[0] ?? '', m, barY - 5);
          ctx.textAlign = 'right';
          ctx.fillStyle = done ? '#3f7d4d' : '#8a3a2c';
          ctx.font = font(right.px);
          ctx.fillText(right.lines[0] ?? numbers, w - m, barY - 5);
        } else {
          const half = (lineH - 2) / 2;
          const left = oneLine(widget.label, w - 2 * m, sizes.filter((s) => s <= half));
          const right = oneLine(numbers, w - 2 * m, sizes.filter((s) => s <= half + 4));
          ctx.textAlign = 'left';
          ctx.fillStyle = '#2b2118';
          ctx.font = font(left.px);
          ctx.fillText(left.lines[0] ?? '', m, m + left.px * 0.85);
          ctx.fillStyle = done ? '#3f7d4d' : '#8a3a2c';
          ctx.font = font(right.px);
          ctx.fillText(right.lines[0] ?? numbers, m, barY - 5);
        }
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
        const pct = `${Math.round(t * 100)}%`;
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
      }),
    [widget.id, widget.label, widget.value, widget.goal, widget.unit, bar, PW, PH],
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
