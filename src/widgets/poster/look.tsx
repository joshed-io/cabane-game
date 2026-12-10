import type { PosterBody } from './fields';
import { Box, Interactable, usePicture, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, fitText } from '../../game/textures';

const PAPER = '#f3ecdc';
const POSTER_FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';

/**
 * A sheet of paper taped to the wall: the picture, fitted whatever its shape, and
 * the words set large, on the paper under it or on a dark band across its foot.
 */
export default function Poster({ p, source }: LookProps<PosterBody>) {
  const widget = p.widget;
  const { pic, failed } = usePicture(source, widget.image, p.zone);
  const large = p.span === 2;
  const over = widget.words === 'over';
  const [maxW, maxH] = large ? [2.9, 1.95] : [1.3, 1.85];
  const m = 0.06;
  const band = (large ? 0.5 : 0.4) + (widget.line ? 0.14 : 0);
  const aspect = pic?.aspect ?? 3 / 4;
  // The picture's size, then the paper around it.
  const iw = Math.min(maxW - 2 * m, (maxH - 2 * m - (over ? 0 : band)) * aspect);
  const ih = iw / aspect;
  const paperW = over ? iw + 2 * m : Math.max(iw + 2 * m, large ? 1.6 : 1.1);
  const paperH = over ? ih + 2 * m : ih + m + band;
  const imageY = over ? 0 : paperH / 2 - m - ih / 2;
  const wordsW = over ? iw : paperW - 2 * m;
  const wordsH = over ? Math.min(band, ih * 0.4) : band - m;
  const wordsY = over ? -ih / 2 + wordsH / 2 : -paperH / 2 + m * 0.5 + wordsH / 2;
  const TW = Math.round(wordsW * 100);
  const TH = Math.round(wordsH * 100);
  const words = useTexture(
    () =>
      drawnTexture(TW, TH, `poster:${widget.id}`, (ctx, _r, w, h) => {
        if (over) {
          const g = ctx.createLinearGradient(0, 0, 0, h);
          g.addColorStop(0, 'rgba(14,11,9,0)');
          g.addColorStop(0.35, 'rgba(14,11,9,0.62)');
          g.addColorStop(1, 'rgba(14,11,9,0.82)');
          ctx.fillStyle = g;
        } else ctx.fillStyle = PAPER;
        ctx.fillRect(0, 0, w, h);
        const ink = over ? '#fbf4e4' : '#1f1812';
        const pad = 4;
        // The line beneath takes up to two lines of the band's foot; the title has the rest, as large as fits.
        const lineArea = widget.line ? Math.min(16, h * 0.34) : 0;
        const top = over ? h * 0.2 : 0;
        const max = large ? 40 : 30;
        const sizes = Array.from({ length: Math.floor((max - 8) / 1.5) + 1 }, (_, i) => max - i * 1.5);
        const fit = fitText(ctx, widget.title, w - 2 * pad, h - top - lineArea - 2 * pad, sizes, (px) => `bold ${px}px ${POSTER_FONT}`, 1.05);
        const sub = widget.line ? fitText(ctx, widget.line, w - 2 * pad, lineArea, [8, 7.5, 7, 6.5, 6, 5.5, 5], (px) => `${px}px ${POSTER_FONT}`, 1.15) : null;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const block = fit.lines.length * fit.lh + (sub ? sub.lines.length * sub.lh + 2 : 0);
        let y = top + (h - top - block) / 2 + fit.lh / 2;
        ctx.fillStyle = ink;
        ctx.font = `bold ${fit.px}px ${POSTER_FONT}`;
        for (const l of fit.lines) {
          ctx.fillText(l, w / 2, y);
          y += fit.lh;
        }
        if (sub) {
          y += 2 - fit.lh / 2 + sub.lh / 2;
          ctx.font = `${sub.px}px ${POSTER_FONT}`;
          ctx.fillStyle = over ? '#e6dcc6' : '#5b4e3f';
          for (const l of sub.lines) {
            ctx.fillText(l, w / 2, y);
            y += sub.lh;
          }
        }
      }),
    [widget.id, widget.title, widget.line, over, TW, TH, large],
  );
  const blank = failed ? '#6d5f55' : '#b9ae99';
  const tape = [
    [-paperW / 2 + 0.04, paperH / 2 - 0.04, 0.7],
    [paperW / 2 - 0.04, paperH / 2 - 0.04, -0.7],
    [-paperW / 2 + 0.04, -paperH / 2 + 0.04, -0.7],
    [paperW / 2 - 0.04, -paperH / 2 + 0.04, 0.7],
  ] as const;
  return (
    <Interactable p={p} box={{ size: [paperW + 0.25, paperH + 0.25, 0.3], at: [0, 0, 0.15] }}>
      <Box size={[paperW, paperH, 0.01]} at={[0, 0, 0.005]} color={PAPER} />
      <mesh position={[0, imageY, 0.012]}>
        <planeGeometry args={[iw, ih]} />
        {pic ? <meshBasicMaterial map={pic.texture} color="#d9d4cc" /> : <meshLambertMaterial color={blank} />}
      </mesh>
      <mesh position={[0, wordsY, over ? 0.014 : 0.012]} receiveShadow>
        <planeGeometry args={[wordsW, wordsH]} />
        <meshLambertMaterial map={words} transparent={over} emissive="#ffffff" emissiveMap={words} emissiveIntensity={0.14} />
      </mesh>
      {tape.map(([x, y, a], i) => (
        <Box key={i} size={[0.17, 0.05, 0.004]} at={[x, y, 0.016]} rot={[0, 0, a]} color="#e4dbc2" />
      ))}
    </Interactable>
  );
}
