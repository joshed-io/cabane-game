import { useDay } from '../useDay';
import { title } from '../../game/lettering';
import { markedDays, shownMonth, type MonthBody } from './fields';
import { Box, Face, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, fitText, FONT, grain, inkOn, wrapText } from '../../game/textures';
import { today } from '../dates';

const SERIF = 'Georgia, "Times New Roman", serif';
const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** A calendar sheet on a nail: the month's name, the grid with its marked days, and the first of them written out. */
export default function Month({ p, style }: LookProps<MonthBody>) {
  const widget = p.widget;
  const day = useDay();
  const tex = useTexture(
    () =>
      drawnTexture(120, 140, `month:${widget.id}`, (ctx, r, w, h) => {
        const dates = widget.days
          .map((d) => String(d.date))
          .filter(Boolean)
          .sort();
        const view = widget.content?.items ? { ...widget, month: (dates.find((d) => d >= day) ?? dates.at(-1))?.slice(0, 7) } : widget;
        const first = shownMonth(view);
        const marked = markedDays(view);
        const now = today();
        const isNow = now.getFullYear() === first.getFullYear() && now.getMonth() === first.getMonth();
        const length = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
        const lead = (first.getDay() + 6) % 7; // Monday first
        const rows = Math.ceil((lead + length) / 7);
        ctx.fillStyle = '#f4eedf';
        ctx.fillRect(0, 0, w, h);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#564738';
        title(ctx, widget.label, 5, 2, w - 10, 22, 12);
        let y = 25;
        // The month's name, as large as fits.
        const name = first.toLocaleDateString([], { month: 'long', year: 'numeric' });
        ctx.fillStyle = '#2b2118';
        const head = fitText(ctx, name, w - 12, 16, [15, 14, 13, 12, 11, 10], (px) => `bold ${px}px ${SERIF}`, 1);
        ctx.font = `bold ${head.px}px ${SERIF}`;
        ctx.fillText(head.lines[0] ?? name, w / 2, y + 7);
        y += 18;
        // The weekdays, then the grid.
        const gx = 6;
        const cw = (w - 12) / 7;
        ctx.font = `bold 6px ${FONT}`;
        WEEKDAYS.forEach((d, i) => {
          ctx.fillStyle = i >= 5 ? '#b3402e' : '#7d705e';
          ctx.fillText(d, gx + cw * (i + 0.5), y);
        });
        y += 5;
        ctx.fillStyle = '#cfc2a4';
        ctx.fillRect(gx, y, w - 12, 0.75);
        const ch = rows > 5 ? 10 : 12;
        const gy = y + 1.5;
        for (let d = 1; d <= length; d++) {
          const k = lead + d - 1;
          const cx = gx + cw * ((k % 7) + 0.5);
          const cy = gy + ch * (Math.floor(k / 7) + 0.5);
          const mark = marked.find((m) => m.day === d);
          if (mark) {
            ctx.fillStyle = mark.colour;
            ctx.fillRect(cx - cw / 2 + 1, cy - ch / 2 + 1, cw - 2, ch - 2);
          }
          if (isNow && d === now.getDate()) {
            ctx.strokeStyle = '#b3402e';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(cx, cy, Math.min(cw, ch) / 2 - 0.2, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.fillStyle = mark ? inkOn(mark.colour) : k % 7 >= 5 ? '#8a5a4c' : '#2b2118';
          ctx.font = `${mark || (isNow && d === now.getDate()) ? 'bold ' : ''}7.5px ${FONT}`;
          ctx.fillText(String(d), cx, cy + 0.5);
        }
        // Under the grid, the first marked days written out, as many as fit.
        y = gy + ch * rows + 4;
        ctx.textAlign = 'left';
        ctx.font = `bold 6.5px ${FONT}`;
        if (!marked.length) {
          ctx.fillStyle = '#564738';
          ctx.fillText(widget.days.length ? 'No matching dates' : 'No dates yet', gx, y + 3);
        }
        const upcoming = isNow ? marked.filter((m) => m.day >= now.getDate() && m.text) : marked.filter((m) => m.text);
        for (const m of upcoming) {
          if (y + 7 > h - 2) break;
          ctx.fillStyle = m.colour;
          ctx.fillRect(gx, y + 0.5, 5, 5);
          ctx.fillStyle = '#2b2118';
          ctx.fillText(wrapText(ctx, `${m.day}  ${m.text}`, w - 22, 1)[0] ?? '', gx + 8, y + 3.3);
          y += 8;
        }
        grain(ctx, r, w, h, 0.012);
      }, 1.2),
    [widget.id, widget.month, widget.label, widget.days, day],
  );
  return (
    <Interactable p={p} box={{ size: [1.4, 1.6, 0.3], at: [0, 0, 0.15] }}>
      {/* The nail, and the sheet on a card backing. */}
      <Box size={[0.04, 0.04, 0.08]} at={[0, 0.78, 0.04]} color="#2a2520" />
      <Box size={[1.26, 1.46, 0.03]} at={[0, 0, 0.015]} color={style.wood} />
      <Face size={[1.2, 1.4]} at={[0, 0, 0.035]} map={tex} glow={0.14} />
    </Interactable>
  );
}
