import { title } from '../../game/lettering';
import type { ScoreboardBody } from './fields';
import { Box, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, fitText, FONT, wrapText } from '../../game/textures';

const LIT = '#ffb547';
const DIGITS = '"Arial Rounded MT Bold", "Helvetica Neue", Helvetica, Arial, sans-serif';

/**
 * A dark board with its figures lit: side by side across two faces, two by two on one.
 * The figures glow in Smooth, as a neon sign does.
 */
export default function Scoreboard({ p, style, glow }: LookProps<ScoreboardBody>) {
  const widget = p.widget;
  const wide = p.span === 2;
  const [PW, PH] = wide ? [290, 104] : [136, 120];
  const shown = widget.figures.slice(0, 4);
  const tex = useTexture(
    () =>
      drawnTexture(PW, PH, `scoreboard:${widget.id}`, (ctx, _r, w, h) => {
        ctx.fillStyle = '#16130f';
        ctx.fillRect(0, 0, w, h);
        let top = 4;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#e8dcc0';
        title(ctx, widget.label, 5, 2, w - 10, 23, 13);
        if (!shown.length) {
          ctx.fillText('No scores yet', w / 2, h / 2);
          return;
        }
        top = 27;
        const cols = wide ? shown.length : Math.min(2, shown.length);
        const rows = Math.ceil(shown.length / cols);
        const cw = (w - 8) / cols;
        const chh = (h - top - 4) / rows;
        shown.forEach((f, i) => {
          const cx = 4 + cw * ((i % cols) + 0.5);
          const y0 = top + chh * Math.floor(i / cols);
          // A cell's frame, then its figure as large as fits, its unit beside, its label under.
          ctx.strokeStyle = '#3a3128';
          ctx.lineWidth = 1;
          ctx.strokeRect(cx - cw / 2 + 2.5, y0 + 1.5, cw - 5, chh - 3);
          const labelH = f.label ? 10 : 0;
          ctx.font = `bold 7px ${FONT}`;
          const unitW = f.unit ? ctx.measureText(f.unit).width + 2 : 0;
          const maxBig = wide ? 50 : 34;
          const sizes = Array.from({ length: Math.floor((maxBig - 10) / 2) + 1 }, (_, k) => maxBig - k * 2);
          const fit = fitText(ctx, f.value, cw - 14 - unitW, chh - labelH - 8, sizes, (px) => `bold ${px}px ${DIGITS}`, 1);
          ctx.font = `bold ${fit.px}px ${DIGITS}`;
          const vw = ctx.measureText(f.value).width;
          const vy = y0 + (chh - labelH) / 2 + 1;
          ctx.fillStyle = LIT;
          ctx.textAlign = 'left';
          const vx = cx - (vw + unitW) / 2;
          ctx.fillText(fit.lines[0] ?? f.value, vx, vy);
          if (f.unit) {
            ctx.font = `bold 7px ${FONT}`;
            ctx.fillStyle = '#c9a46a';
            ctx.fillText(f.unit, vx + vw + 2, vy + fit.px * 0.22);
          }
          if (f.label) {
            ctx.textAlign = 'center';
            ctx.font = `bold 7px ${FONT}`;
            ctx.fillStyle = '#e8dcc0';
            ctx.fillText(wrapText(ctx, f.label.toUpperCase(), cw - 10, 1)[0] ?? '', cx, y0 + chh - 8);
          }
        });
      }, PW / 100),
    [widget.id, widget.label, widget.figures, PW, PH],
  );
  const W = PW / 100;
  const H = PH / 100;
  return (
    <Interactable p={p} box={{ size: [W + 0.25, H + 0.25, 0.3], at: [0, 0, 0.15] }}>
      <Box size={[W + 0.12, H + 0.12, 0.08]} at={[0, 0, 0.04]} color={style.wood} />
      <mesh position={[0, 0, 0.082]}>
        <planeGeometry args={[W, H]} />
        {/* Brighter than white where the figures are, which is what the glow picks up. */}
        <meshBasicMaterial map={tex} color={glow ? [1.6, 1.6, 1.6] : '#ffffff'} toneMapped={!glow} />
      </mesh>
    </Interactable>
  );
}
