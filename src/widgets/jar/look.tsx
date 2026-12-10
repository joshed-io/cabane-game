import type { JarBody } from './fields';
import { Face, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, fitText, FONT, grain, shade } from '../../game/textures';

const R = 0.085;
const H = 0.22;

/** A glass jar, filled as far as the count has come, with a paper label giving the count. */
export default function Jar({ p }: LookProps<JarBody>) {
  const widget = p.widget;
  const share = Math.max(0, Math.min(1, widget.value / widget.max));
  const fill = widget.colour ?? '#d9a441';
  const level = Math.max(0.002, share * (H - 0.02));
  const label = useTexture(
    () =>
      drawnTexture(64, 40, `jar:${widget.id}:${widget.value}:${widget.label}`, (ctx, r, w, h) => {
        ctx.fillStyle = '#f1e8d2';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#2b2118';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `bold 17px ${FONT}`;
        ctx.fillText(`${widget.value}`, w / 2, 14);
        const t = fitText(ctx, widget.label, w - 6, 14, [9, 8, 7, 6], (px) => `${px}px ${FONT}`, 1.1);
        t.lines.forEach((l, i) => ctx.fillText(l, w / 2, 31 + (i - (t.lines.length - 1) / 2) * t.lh));
        grain(ctx, r, w, h, 0.02);
      }),
    [widget.id, widget.value, widget.label],
  );
  return (
    <Interactable p={p} box={{ size: [0.32, 0.34, 0.32], at: [0, 0.15, 0] }}>
      {/* What fills it, then the glass round it. */}
      <mesh position={[0, 0.01 + level / 2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[R - 0.006, R - 0.006, level, 28]} />
        <meshLambertMaterial color={fill} />
      </mesh>
      <mesh position={[0, H / 2, 0]}>
        <cylinderGeometry args={[R, R, H, 28, 1, true]} />
        <meshLambertMaterial color="#cfe3e6" transparent opacity={0.28} depthWrite={false} />
      </mesh>
      <mesh position={[0, 0.005, 0]} receiveShadow>
        <cylinderGeometry args={[R, R, 0.01, 28]} />
        <meshLambertMaterial color="#b8cfd2" transparent opacity={0.5} />
      </mesh>
      {/* The lid. */}
      <mesh position={[0, H + 0.015, 0]} castShadow>
        <cylinderGeometry args={[R + 0.006, R + 0.006, 0.03, 28]} />
        <meshLambertMaterial color={shade(fill, -0.35)} />
      </mesh>
      <Face size={[0.12, 0.075]} at={[0, H * 0.45, R + 0.002]} map={label} glow={0.12} />
    </Interactable>
  );
}
