import { useDay } from '../useDay';
import { title } from '../../game/lettering';
import type { CalendarBody } from './fields';
import { dateOf, daysTo, upcoming } from './fields';
import { Box, Face, HAND, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, fitText, FONT, grain } from '../../game/textures';

/** How far each leaf leans back from upright. */
const LEAN = 0.38;
const H = 0.55;

/** A desk calendar, a tent of two leaves: the front one shows the nearest date to come and what it is. */
export default function Calendar({ p, style }: LookProps<CalendarBody>) {
  const widget = p.widget;
  const { next } = upcoming(widget.dates);
  const day = next ? dateOf(next.date) : null;
  const n = next ? daysTo(next.date) : Number.NaN;
  // Repainted once a day, as well as when the dates change.
  const today = useDay();
  const tex = useTexture(
    () =>
      drawnTexture(112, 124, `calendar:${widget.id}:${next?.date}:${next?.text}:${today}`, (ctx, r, w, h) => {
        ctx.fillStyle = '#f3eddf';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = n === 0 || n === 1 ? '#c2412d' : '#a6382a';
        ctx.fillRect(0, 0, w, 20);
        ctx.fillStyle = '#fbf2dc';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `bold 11px ${FONT}`;
        ctx.fillText(
          day
            ? day
                .toLocaleDateString([], { month: 'short', year: day.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
                .toUpperCase()
            : '—',
          w / 2,
          11,
        );
        ctx.fillStyle = '#2b2118';
        ctx.font = `bold 34px ${FONT}`;
        ctx.fillText(day ? String(day.getDate()) : '·', w / 2, 41);
        ctx.fillStyle = '#5b4a3a';
        ctx.font = `bold 9px ${FONT}`;
        ctx.fillText(
          !next
            ? widget.dates.length
              ? widget.dates.every((i) => !i.date)
                ? 'Check dates'
                : 'No dates ahead'
              : 'No dates yet'
            : n === 0
              ? 'TODAY'
              : n === 1
                ? 'TOMORROW'
                : `in ${n} days`,
          w / 2,
          62,
        );
        if (next) {
          ctx.fillStyle = '#2b2118';
          const t = fitText(ctx, next.text, w - 10, 22, [9, 8, 7], (px) => `${px}px ${HAND}`, 1.15);
          t.lines.forEach((l, i) => ctx.fillText(l, w / 2, 76 + (i - (t.lines.length - 1) / 2) * t.lh));
        }
        ctx.fillStyle = '#812f23';
        ctx.fillRect(0, 91, w, h - 91);
        ctx.fillStyle = '#fff9ea';
        title(ctx, widget.label, 4, 92, w - 8, 30, 13);
        grain(ctx, r, w, h, 0.02);
      }),
    [widget.id, widget.label, widget.dates, next?.date, next?.text, today],
  );
  const leafH = H / Math.cos(LEAN);
  return (
    <Interactable p={p} box={{ size: [0.36, 0.3, 0.36], at: [0, 0.13, 0] }}>
      {/* The front leaf, leaning back. */}
      <group position={[0, 0, H * Math.tan(LEAN)]} rotation={[-LEAN, 0, 0]}>
        <Box size={[0.55, leafH, 0.008]} at={[0, leafH / 2, 0]} color={style.wood} />
        <Face size={[0.53, leafH - 0.02]} at={[0, leafH / 2, 0.005]} map={tex} glow={0.15} />
      </group>
      {/* The back leaf, leaning the other way to meet it. */}
      <group position={[0, 0, -H * Math.tan(LEAN)]} rotation={[LEAN, 0, 0]}>
        <Box size={[0.55, leafH, 0.008]} at={[0, leafH / 2, 0]} color={style.wood} />
      </group>
      {/* The rings along the top. */}
      {[-0.06, -0.02, 0.02, 0.06].map((x) => (
        <Box key={x} size={[0.008, 0.02, 0.02]} at={[x, H + 0.004, 0]} color="#8a8a8a" />
      ))}
    </Interactable>
  );
}
