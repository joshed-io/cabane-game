import { useDay } from '../useDay';
import { title } from '../../game/lettering';
import { dated, type TimelineBody } from './fields';
import { Box, Face, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, FONT, grain, wrapText } from '../../game/textures';
import { sayDate, today } from '../dates';

/**
 * A long strip of paper with a line across it. Each event is a dot at its date;
 * its label goes above or below, taking turns, and a label that would touch its
 * neighbour on both sides is left to the panel.
 */
export default function Timeline({ p, style }: LookProps<TimelineBody>) {
  const widget = p.widget;
  const wide = p.span === 2;
  const [PW, PH] = wide ? [300, 100] : [140, 116];
  const day = useDay();
  const tex = useTexture(
    () =>
      drawnTexture(PW, PH, `timeline:${widget.id}`, (ctx, r, w, h) => {
        const events = dated(widget);
        const now = today().getTime();
        ctx.fillStyle = '#f1ead6';
        ctx.fillRect(0, 0, w, h);
        const top = 31;
        ctx.fillStyle = '#2b2118';
        title(ctx, widget.label, 6, 3, w - 12, 25);
        if (!events.length) {
          ctx.textAlign = 'center';
          ctx.font = 'bold 11px ' + FONT;
          ctx.fillText(widget.events.length ? 'Check event dates' : 'No events yet', w / 2, h * 0.6);
          return;
        }
        const axis = Math.round(top + (h - top) / 2);
        const mx = 12;
        const first = events[0]!.at.getTime();
        const last = events[events.length - 1]!.at.getTime();
        const span = last - first || 365 * 86_400_000;
        const lo = first - span * 0.04 - (last === first ? span / 2 : 0);
        const hi = last + span * 0.04 + (last === first ? span / 2 : 0);
        const x = (t: number) => mx + ((t - lo) / (hi - lo)) * (w - 2 * mx);
        // The line, with an arrow at the end.
        ctx.fillStyle = '#5b4e3f';
        ctx.fillRect(mx - 4, axis - 0.75, w - 2 * mx + 6, 1.5);
        ctx.beginPath();
        ctx.moveTo(w - mx + 6, axis);
        ctx.lineTo(w - mx + 1, axis - 3);
        ctx.lineTo(w - mx + 1, axis + 3);
        ctx.fill();
        // Today, when it falls inside.
        if (now >= first && now <= last) {
          const tx = x(now);
          ctx.fillStyle = '#b3402e';
          ctx.fillRect(tx - 0.75, axis - 9, 1.5, 18);
          ctx.font = `bold 5.5px ${FONT}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillText('TODAY', tx, axis + 10);
        }
        // Labels: above, then below, taking turns; a label goes where it doesn't touch the last one on that side.
        const maxW = wide ? 66 : 54;
        const right = { above: -Infinity, below: -Infinity };
        let prefer: 'above' | 'below' = 'above';
        const todayBox = now >= first && now <= last ? { l: x(now) - 10, r: x(now) + 10 } : null;
        for (const e of events) {
          const ex = x(e.at.getTime());
          const past = e.at.getTime() < now;
          ctx.font = `bold 8px ${FONT}`;
          const lines = e.text ? wrapText(ctx, e.text, maxW, 2) : [];
          const date = sayDate(e.at, e.precision);
          const lw = Math.max(...lines.map((l) => ctx.measureText(l).width), ((ctx.font = `6.5px ${FONT}`), ctx.measureText(date).width));
          const centred = Math.max(2, Math.min(w - 2 - lw, ex - lw / 2));
          const boxH = 8 + lines.length * 9;
          const sides: Array<'above' | 'below'> = [prefer, prefer === 'above' ? 'below' : 'above'];
          for (const side of sides) {
            // Centred on its dot, or nudged right to clear its neighbour (and, below, the word TODAY), as long as it still starts near its dot.
            let l = Math.max(centred, right[side] + 4);
            if (side === 'below' && todayBox && l < todayBox.r && l + lw > todayBox.l) l = Math.max(l, todayBox.r + 2);
            if (l > ex + 4 || l + lw > w - 2) continue;
            const y0 = side === 'above' ? axis - 8 - boxH : axis + 8;
            if (y0 < top) continue;
            ctx.fillStyle = '#a89a80';
            ctx.fillRect(ex - 0.5, side === 'above' ? y0 + boxH : axis, 1, side === 'above' ? axis - y0 - boxH : y0 - axis);
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.font = `6.5px ${FONT}`;
            ctx.fillStyle = '#8a3a2c';
            ctx.fillText(date, l, y0);
            ctx.font = `bold 8px ${FONT}`;
            ctx.fillStyle = past ? '#5b4e3f' : '#2b2118';
            lines.forEach((t, i) => ctx.fillText(t, l, y0 + 8 + i * 9));
            right[side] = l + lw;
            prefer = side === 'above' ? 'below' : 'above';
            break;
          }
          // The dot: filled once it's happened, open while it's to come.
          ctx.beginPath();
          ctx.arc(ex, axis, 2.8, 0, Math.PI * 2);
          ctx.fillStyle = past ? '#2b2118' : '#f1ead6';
          ctx.fill();
          ctx.strokeStyle = '#2b2118';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
        grain(ctx, r, w, h, 0.015);
      }, PW / 100),
    [widget.id, widget.label, widget.events, PW, PH, day],
  );
  const W = PW / 100;
  const H = PH / 100;
  return (
    <Interactable p={p} box={{ size: [W + 0.25, H + 0.25, 0.3], at: [0, 0, 0.15] }}>
      <Box size={[W + 0.1, H + 0.1, 0.04]} at={[0, 0, 0.02]} color={style.wood} />
      <Face size={[W, H]} at={[0, 0, 0.045]} map={tex} glow={0.14} />
    </Interactable>
  );
}
