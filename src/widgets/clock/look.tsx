import { daysLeft, target, type ClockBody } from './fields';
import { Box, Face, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, fitText, FONT, grain } from '../../game/textures';
import { sayDate, todayKey } from '../dates';

const SERIF = 'Georgia, "Times New Roman", serif';

/** A countdown card: what it counts to on a red band, the days left large, the date beneath. */
export default function Clock({ p, style }: LookProps<ClockBody>) {
  const widget = p.widget;
  const day = todayKey(); // redrawn when the world reloads on another day
  const n = daysLeft(widget) ?? 0;
  const soon = widget.warn !== null && n >= 0 && n <= widget.warn;
  const tex = useTexture(
    () =>
      drawnTexture(120, 120, `clock:${widget.id}`, (ctx, r, w, h) => {
        ctx.fillStyle = '#f1ead6';
        ctx.fillRect(0, 0, w, h);
        // The band at the top, with what it counts to.
        ctx.fillStyle = soon ? '#b3402e' : '#8a3a2c';
        ctx.fillRect(0, 0, w, 30);
        ctx.fillStyle = '#f6ecd4';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const sizes = [13, 12, 11, 10, 9, 8, 7];
        const head = fitText(ctx, widget.label, w - 12, 26, sizes, (px) => `bold ${px}px ${FONT}`, 1.1);
        head.lines.forEach((l, i) => ctx.fillText(l, w / 2, 15 + (i - (head.lines.length - 1) / 2) * head.lh));
        // The days, as large as fit.
        const big = n === 0 ? 'Today' : String(Math.abs(n));
        const words = n === 0 ? '' : n === 1 ? 'day to go' : n > 1 ? 'days to go' : n === -1 ? 'day ago' : 'days ago';
        ctx.fillStyle = n < 0 ? '#7d705e' : '#2b2118';
        const num = fitText(ctx, big, w - 14, n === 0 ? 40 : 52, [56, 52, 48, 44, 40, 36, 32, 28, 24], (px) => `bold ${px}px ${SERIF}`, 1);
        ctx.font = `bold ${num.px}px ${SERIF}`;
        ctx.fillText(num.lines[0] ?? big, w / 2, n === 0 ? 62 : 60);
        ctx.font = `bold 10px ${FONT}`;
        ctx.fillStyle = '#5b4e3f';
        if (words) ctx.fillText(words.toUpperCase(), w / 2, 92);
        const t = target(widget.until);
        ctx.font = `9px ${FONT}`;
        ctx.fillStyle = '#7d705e';
        if (t) ctx.fillText(sayDate(t, 'day'), w / 2, 107);
        grain(ctx, r, w, h, 0.015);
      }),
    [widget.id, widget.label, widget.until, n, soon, day],
  );
  return (
    <Interactable p={p} box={{ size: [1.2, 1.2, 0.3], at: [0, 0, 0.15] }}>
      <Box size={[1.08, 1.08, 0.05]} at={[0, 0, 0.025]} color={style.wood} />
      <Face size={[0.96, 0.96]} at={[0, 0, 0.055]} map={tex} glow={0.14} />
    </Interactable>
  );
}
