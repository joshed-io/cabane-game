import type { SignBody, SignLook } from './fields';
import { Box, Face, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, fitText, grain, inkOn, shade } from '../../game/textures';

const SIGN_FONT: Record<SignLook, string> = {
  plaque: 'Georgia, "Times New Roman", serif',
  banner: 'Georgia, "Times New Roman", serif',
  chalk: '"Chalkboard SE", "Comic Sans MS", "Segoe Print", "Bradley Hand", cursive',
  neon: '"Arial Rounded MT Bold", "Helvetica Neue", Helvetica, Arial, sans-serif',
};

/** Words on the wall, as large as the sign allows: a painted plaque, a cloth banner, a chalked slate or a neon. */
export default function Sign({ p, style, glow }: LookProps<SignBody>) {
  const widget = p.widget;
  const wide = p.span === 2;
  const [PW, PH] = wide ? [360, 96] : [172, 66];
  const { look } = widget;
  const ground = look === 'neon' ? '#17141c' : (widget.colour ?? (look === 'plaque' ? '#3b2a1c' : look === 'banner' ? '#efe6cf' : '#27302c'));
  const ink = look === 'neon' ? (widget.colour ?? '#ff6fae') : look === 'chalk' ? '#eef2e6' : inkOn(ground, '#2b2118', '#f3e2b8');
  const tex = useTexture(
    () =>
      drawnTexture(PW, PH, `sign:${widget.id}`, (ctx, r, w, h) => {
        ctx.fillStyle = ground;
        ctx.fillRect(0, 0, w, h);
        const m = look === 'plaque' ? 9 : 7;
        if (look === 'plaque') {
          // Boards, and a painted line inside the edge.
          for (let y = 0; y < h; y += 22) {
            ctx.fillStyle = `rgba(0,0,0,${0.05 + r() * 0.08})`;
            ctx.fillRect(0, y, w, 1);
          }
          ctx.strokeStyle = ink;
          ctx.globalAlpha = 0.7;
          ctx.lineWidth = 1.5;
          ctx.strokeRect(4.5, 4.5, w - 9, h - 9);
          ctx.globalAlpha = 1;
        } else if (look === 'banner') {
          // A hem top and bottom in the room's colour, and the fall of the cloth.
          ctx.fillStyle = style.accent;
          ctx.fillRect(0, 0, w, 4);
          ctx.fillRect(0, h - 4, w, 4);
          for (let x = 0; x < w; x += 24) {
            ctx.fillStyle = `rgba(255,255,255,${0.02 + r() * 0.05})`;
            ctx.fillRect(x, 0, 12, h);
          }
        } else if (look === 'chalk') {
          for (let k = 0; k < 10; k++) {
            ctx.fillStyle = `rgba(230,236,226,${0.03 + r() * 0.04})`;
            ctx.fillRect(Math.floor(r() * w), Math.floor(r() * h), 20 + Math.floor(r() * 50), 2 + Math.floor(r() * 4));
          }
        }
        const max = wide ? 44 : 30;
        const sizes = Array.from({ length: Math.floor((max - 7) / 1.5) + 1 }, (_, i) => max - i * 1.5);
        const fit = fitText(ctx, widget.text, w - 2 * m - 6, h - 2 * m - 2, sizes, (px) => `bold ${px}px ${SIGN_FONT[look]}`, 1.12);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = ink;
        if (look === 'neon') {
          // The tube's halo, then the tube.
          ctx.shadowColor = ink;
          ctx.shadowBlur = fit.px * 0.5 * (ctx.canvas.width / w);
          fit.lines.forEach((l, i) => ctx.fillText(l, w / 2, h / 2 + (i - (fit.lines.length - 1) / 2) * fit.lh));
          ctx.shadowBlur = 0;
        }
        fit.lines.forEach((l, i) => ctx.fillText(l, w / 2, h / 2 + (i - (fit.lines.length - 1) / 2) * fit.lh + 1));
        if (look !== 'neon') grain(ctx, r, w, h, look === 'chalk' ? 0.02 : 0.03);
      }),
    [widget.id, widget.text, look, ground, ink, style.accent, PW, PH],
  );
  const W = PW / 100;
  const H = PH / 100;
  const frame = look === 'chalk' ? style.wood : shade(ground, -0.08);
  return (
    <Interactable p={p} box={{ size: [W + 0.2, H + 0.3, 0.3], at: [0, 0, 0.15] }}>
      {look === 'banner' ? (
        <>
          {/* A rod on two brackets, and the cloth hanging from it. */}
          <Box size={[W + 0.2, 0.04, 0.04]} at={[0, H / 2 + 0.03, 0.06]} color={style.wood} />
          {[-W / 2 - 0.04, W / 2 + 0.04].map((x) => (
            <Box key={x} size={[0.04, 0.04, 0.08]} at={[x, H / 2 + 0.03, 0.04]} color="#2a2520" />
          ))}
          <Face size={[W, H]} at={[0, 0, 0.045]} map={tex} glow={0.14} />
        </>
      ) : look === 'neon' ? (
        <>
          <Box size={[W + 0.06, H + 0.06, 0.04]} at={[0, 0, 0.02]} color="#17141c" />
          <mesh position={[0, 0, 0.042]}>
            <planeGeometry args={[W, H]} />
            {/* Brighter than white where the letters are, which is what the glow picks up. */}
            <meshBasicMaterial map={tex} color={glow ? [2.3, 2.3, 2.3] : '#ffffff'} toneMapped={!glow} />
          </mesh>
        </>
      ) : (
        <>
          <Box size={[W + 0.1, H + 0.1, 0.05]} at={[0, 0, 0.025]} color={frame} />
          <Face size={[W, H]} at={[0, 0, 0.055]} map={tex} glow={0.14} />
        </>
      )}
    </Interactable>
  );
}
