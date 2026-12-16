import { useDay } from '../useDay';
import { title } from '../../game/lettering';
import { Box, Face, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, FONT, wrapText } from '../../game/textures';
import { readDate, daysBetween, today, sayDate } from '../dates';
import type { CalendarBody } from '../calendar/fields';

export default function Upcoming({ p, style }: LookProps<CalendarBody>) {
  const { widget } = p;
  const day = useDay();
  const tex = useTexture(
    () =>
      drawnTexture(248, 212, widget.id, (ctx, _, w, h) => {
        const dates = widget.dates
          .flatMap((item) => {
            const at = readDate(item.date)?.date;
            return at && at >= today() ? [{ at, text: item.text }] : [];
          })
          .sort((a, b) => +a.at - +b.at);
        ctx.fillStyle = '#fff7e2';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#16483f';
        ctx.fillRect(0, 0, w, 34);
        ctx.fillStyle = '#fff6d8';
        title(ctx, widget.label, 6, 1, w - 12, 32, 17);
        ctx.textBaseline = 'middle';
        ctx.font = 'bold 12px ' + FONT;
        ctx.fillStyle = '#374340';
        if (!dates.length)
          ctx.fillText(!widget.dates.length ? 'No dates yet' : widget.dates.every((i) => !i.date) ? 'Check dates' : 'No dates ahead', 10, 60);
        dates.slice(0, 5).forEach(({ at, text }, i) => {
          const y = 42 + i * 33;
          const n = daysBetween(today(), at);
          ctx.fillStyle = '#a23924';
          ctx.font = 'bold 10px ' + FONT;
          ctx.fillText(sayDate(at, 'day', at.getFullYear() !== today().getFullYear()), 8, y);
          ctx.textAlign = 'right';
          ctx.fillText(n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : 'in ' + n + ' days', w - 8, y);
          ctx.textAlign = 'left';
          ctx.fillStyle = '#253b35';
          ctx.font = 'bold 11px ' + FONT;
          const name = text || 'Untitled';
          if (ctx.measureText(name).width > w - 16) ctx.font = 'bold 10px ' + FONT;
          wrapText(ctx, name, w - 16, 2).forEach((line, j) => ctx.fillText(line, 8, y + 10 + j * 10, w - 16));
          ctx.fillStyle = '#d2c8a9';
          ctx.fillRect(6, y + 26, w - 12, 1);
        });
        if (dates.length > 5) {
          ctx.fillStyle = '#16483f';
          ctx.font = 'bold 10px ' + FONT;
          ctx.fillText('+' + (dates.length - 5) + ' more', 8, h - 5);
        }
      }, 1.44),
    [widget, day],
  );
  return (
    <Interactable p={p}>
      <Box size={[1.5, 1.3, 0.04]} at={[0, 0, 0.02]} color={style.wood} />
      <Face size={[1.44, 1.23]} at={[0, 0, 0.043]} map={tex} glow={0.16} />
    </Interactable>
  );
}
