import { useMemo } from 'react';
import { onSlate, sinceDay, type SlateBody } from './fields';
import { Box, Face, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, fitText, grain } from '../../game/textures';
import { mergeRows, useVisitRows } from '../../ui/kit';

/** Chalk written by hand: the sign's chalk letters, but not bold. */
const CHALK = '"Chalkboard SE", "Comic Sans MS", "Segoe Print", "Bradley Hand", cursive';
const SLATE = '#262e2a';
const CHALK_INK = '#eef2e6';

/**
 * A school slate in a wooden frame, with a ledge holding a stick of chalk and a
 * duster: the last line written on it, chalked by hand as large as it fits,
 * a small title above and, under it, since when.
 */
export default function Slate({ p, style, source }: LookProps<SlateBody>) {
  const widget = p.widget;
  const wide = p.span === 2;
  // The words get the same box as a sign's of the same size; the title and the date get a band each.
  const [PW, PH] = wide ? [360, 126] : [172, 92];
  const [TOP, FOOT] = wide ? [20, 14] : [15, 11];
  const mine = useVisitRows(widget, source);
  const shown = useMemo(() => onSlate(widget, mergeRows(widget.rows ?? [], mine)), [widget, mine]);
  const words = shown?.text ?? '';
  const since = shown?.since ? `since ${sinceDay(shown.since)}` : '';
  const tex = useTexture(
    () =>
      drawnTexture(PW, PH, `slate:${widget.id}:${PW}`, (ctx, r, w, h) => {
        ctx.fillStyle = SLATE;
        ctx.fillRect(0, 0, w, h);
        // What earlier lines left behind: wiped arcs of chalk dust.
        ctx.strokeStyle = 'rgba(225,232,220,0.05)';
        ctx.lineCap = 'round';
        for (let k = 0; k < 7; k++) {
          ctx.lineWidth = 6 + r() * 10;
          ctx.beginPath();
          const x = r() * w;
          const y = r() * h;
          ctx.arc(x, y + 30, 30 + r() * 40, Math.PI * 1.15, Math.PI * 1.85);
          ctx.stroke();
        }
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = CHALK_INK;
        // The title, small, with a chalk line under it. Faint on a blank slate.
        if (widget.title) {
          ctx.globalAlpha = words ? 0.8 : 0.35;
          ctx.font = `${wide ? 13 : 9.5}px ${CHALK}`;
          ctx.fillText(widget.title, w / 2, TOP / 2 + 2, w - 20);
          const tw = Math.min(w - 20, ctx.measureText(widget.title).width);
          ctx.fillRect(w / 2 - tw / 2, TOP - 1, tw, 0.8);
          ctx.globalAlpha = 1;
        }
        if (words) {
          // The sign's fitting rule, in a hand that isn't the level's: no bold, each line a little askew.
          const m = 7;
          const max = wide ? 44 : 30;
          const sizes = Array.from({ length: Math.floor((max - 7) / 1.5) + 1 }, (_, i) => max - i * 1.5);
          const boxH = h - TOP - FOOT;
          const fit = fitText(ctx, words, w - 2 * m - 6, boxH - 4, sizes, (px) => `${px}px ${CHALK}`, 1.12);
          const mid = TOP + boxH / 2;
          fit.lines.forEach((l, i) => {
            ctx.save();
            ctx.translate(w / 2 + (r() - 0.5) * 3, mid + (i - (fit.lines.length - 1) / 2) * fit.lh + 1);
            ctx.rotate((r() - 0.5) * 0.03);
            ctx.fillText(l, 0, 0);
            ctx.restore();
          });
        }
        if (since) {
          ctx.globalAlpha = 0.6;
          ctx.font = `${wide ? 10 : 7.5}px ${CHALK}`;
          ctx.textAlign = 'right';
          ctx.fillText(since, w - 8, h - FOOT / 2 - 1);
          ctx.globalAlpha = 1;
        }
        grain(ctx, r, w, h, 0.02);
      }),
    [widget.id, widget.title, words, since, PW, PH, TOP, FOOT, wide],
  );
  const W = PW / 100;
  const H = PH / 100;
  const ledge = -H / 2 - 0.08;
  return (
    <Interactable p={p}>
      <Box size={[W + 0.12, H + 0.12, 0.05]} at={[0, 0, 0.025]} color={style.wood} />
      <Face size={[W, H]} at={[0, 0, 0.055]} map={tex} glow={0.14} />
      {/* The ledge, a stick of chalk and a felt duster: what says someone writes on it. */}
      <Box size={[W + 0.12, 0.035, 0.11]} at={[0, ledge, 0.055]} color={style.wood} />
      <Box size={[0.09, 0.016, 0.016]} at={[W / 2 - 0.25, ledge + 0.026, 0.07]} color="#f1efe6" />
      <Box size={[0.15, 0.035, 0.06]} at={[-W / 2 + 0.2, ledge + 0.035, 0.07]} color="#3a2f26" />
      <Box size={[0.15, 0.012, 0.06]} at={[-W / 2 + 0.2, ledge + 0.012, 0.07]} color="#9a9a90" />
    </Interactable>
  );
}
