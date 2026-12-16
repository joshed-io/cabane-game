import { title } from '../../game/lettering';
import type { ChartBody } from './fields';
import { Box, Face, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, FONT, grain } from '../../game/textures';

/** A chart on paper, in a frame: the line or the bars, the level to reach, and the latest figure. */
export default function Chart({ p, style }: LookProps<ChartBody>) {
  const widget = p.widget;
  const wide = p.span === 2;
  const [PW, PH] = wide ? [290, 150] : [150, 104];
  const tex = useTexture(
    () =>
      drawnTexture(PW, PH, `chart:${widget.id}`, (ctx, r, w, h) => {
        ctx.fillStyle = '#f1ead6';
        ctx.fillRect(0, 0, w, h);
        const { values, goal } = widget;
        ctx.fillStyle = '#2b2118';
        title(ctx, widget.label, 5, 2, w - 34, 22, 12);
        if (!values.length) {
          ctx.fillText('No points yet', 12, h / 2);
          return;
        }
        const lo = Math.min(...values, goal ?? Infinity);
        const hi = Math.max(...values, goal ?? -Infinity);
        const pad = (hi - lo || 1) * 0.12;
        const box = { x: 10, y: 24, w: w - 20, h: h - 36 };
        const px = (i: number) => box.x + (values.length === 1 ? box.w / 2 : (i / (values.length - 1)) * box.w);
        const py = (v: number) => box.y + box.h - ((v - (lo - pad)) / (hi - lo + 2 * pad)) * box.h;
        ctx.fillStyle = '#2b2118';
        ctx.textBaseline = 'top';
        ctx.textAlign = 'left';
        ctx.font = `bold 11px ${FONT}`;
        const last = `${values[values.length - 1]}${widget.unit ? ` ${widget.unit}` : ''}`;

        ctx.textAlign = 'right';
        ctx.fillStyle = '#b3402e';
        ctx.fillText(last, w - 8, 7);
        // Faint rules, then the axis.
        ctx.fillStyle = '#d8cdb2';
        for (let k = 1; k < 4; k++) ctx.fillRect(box.x, Math.round(box.y + (box.h * k) / 4), box.w, 1);
        ctx.fillStyle = '#7d705e';
        ctx.fillRect(box.x, box.y + box.h, box.w, 1.5);
        if (goal !== undefined) {
          ctx.fillStyle = '#3f7d4d';
          for (let x = box.x; x < box.x + box.w; x += 8) ctx.fillRect(x, Math.round(py(goal)), 5, 1.5);
        }
        if (widget.draw === 'bars') {
          const bw = Math.max(2, Math.min(18, (box.w / values.length) * 0.66));
          const step = box.w / values.length;
          values.forEach((v, i) => {
            ctx.fillStyle = i === values.length - 1 ? '#b3402e' : '#4f6f8f';
            const x = box.x + step * (i + 0.5) - bw / 2;
            ctx.fillRect(x, py(v), bw, box.y + box.h - py(v));
          });
        } else {
          ctx.strokeStyle = '#33506b';
          ctx.lineWidth = 2;
          ctx.lineJoin = 'round';
          ctx.beginPath();
          values.forEach((v, i) => (i ? ctx.lineTo(px(i), py(v)) : ctx.moveTo(px(i), py(v))));
          ctx.stroke();
          ctx.fillStyle = '#b3402e';
          ctx.beginPath();
          ctx.arc(px(values.length - 1), py(values[values.length - 1]!), 3, 0, Math.PI * 2);
          ctx.fill();
        }
        grain(ctx, r, w, h, 0.015);
      }, PW / 100),
    [widget.id, widget.label, widget.values, widget.goal, widget.unit, widget.draw, PW, PH],
  );
  const W = PW / 100;
  const H = PH / 100;
  return (
    <Interactable p={p} box={{ size: [W + 0.25, H + 0.25, 0.3], at: [0, 0, 0.15] }}>
      <Box size={[W + 0.12, H + 0.12, 0.05]} at={[0, 0, 0.025]} color={style.wood} />
      <Face size={[W, H]} at={[0, 0, 0.055]} map={tex} glow={0.14} />
    </Interactable>
  );
}
